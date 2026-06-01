import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import mysql from 'mysql2/promise';

// 源数据库配置结构（与 sync.ts 中的 SourceDbConfig 保持一致）
interface SourceDbConfig {
  name: string;
  host: string;
  port: string;
  user: string;
  password: string;
  database: string;
}

/**
 * POST /api/admin/queue
 * 管理员操作：将所有源库的 last_sync_sid_<name> 跳跃到各自当前最大 IR_SID，
 * 从而丢弃中间所有积压，让 Worker 从最新数据重新开始处理。
 *
 * NOTE: 此操作不可逆，被跳过的历史积压数据将不再被处理。
 *       多库场景下同时跳过所有库的积压。
 */
export async function POST(request: Request) {
  const connections: mysql.Connection[] = [];

  try {
    // 从 Setting 表读取源库配置
    const settings = await prisma.setting.findMany();
    const configMap = settings.reduce((acc: Record<string, string>, s) => {
      acc[s.id] = s.value;
      return acc;
    }, {});

    // 解析多库配置（优先 source_dbs_json，兜底旧单库字段）
    const sourceDbs: SourceDbConfig[] = [];
    try {
      const raw = configMap.source_dbs_json?.trim();
      if (raw && raw !== '[]') {
        const parsed: SourceDbConfig[] = JSON.parse(raw);
        for (const db of parsed) {
          if (db.host && db.name) sourceDbs.push(db);
        }
      }
    } catch (e) {
      console.error('[QueueSkip] Failed to parse source_dbs_json:', e);
    }

    // 向后兼容：无新配置时从旧字段构建
    if (sourceDbs.length === 0) {
      const host = configMap.source_db_host || process.env.SOURCE_DB_HOST || '';
      if (host) {
        sourceDbs.push({
          name: 'default',
          host,
          port: configMap.source_db_port || process.env.SOURCE_DB_PORT || '3306',
          user: configMap.source_db_user || process.env.SOURCE_DB_USER || '',
          password: configMap.source_db_password || process.env.SOURCE_DB_PASSWORD || '',
          database: configMap.source_db_name || process.env.SOURCE_DB_NAME || '',
        });
      }
    }

    // 解析请求体中的 dbName
    let targetDbName = '';
    try {
      const body = await request.json();
      if (body && body.dbName) {
        targetDbName = body.dbName;
      }
    } catch (e) {
      // 忽略解析错误，可能没有传 body
    }

    if (sourceDbs.length === 0) {
      return NextResponse.json(
        { success: false, error: '源数据库尚未配置，无法执行跳过操作' },
        { status: 400 }
      );
    }

    // 并行连接所有源库并获取各自的最大 SID
    const dbsToProcess = targetDbName ? sourceDbs.filter(db => db.name === targetDbName) : sourceDbs;

    if (dbsToProcess.length === 0) {
       return NextResponse.json(
        { success: false, error: `未找到名称为 ${targetDbName} 的数据库配置` },
        { status: 404 }
      );
    }

    const promises = dbsToProcess.map(async (db) => {
      const cursorKey = `last_sync_sid_${db.name}`;
      const skipFloorKey = `admin_skip_floor_sid_${db.name}`;
      let connection: mysql.Connection | null = null;
      try {
        connection = await mysql.createConnection({
          host: db.host,
          port: Number(db.port) || 3306,
          user: db.user,
          password: db.password,
          database: db.database,
          connectTimeout: 8000,
        });

        const [rows]: any = await connection.execute(
          `SELECT MAX(IR_SID) as maxSid FROM urlcontent`
        );
        const maxSid: number = rows[0]?.maxSid ?? 0;

        if (maxSid === 0) {
          console.warn(`[QueueSkip] ${db.name}: urlcontent empty or query failed, skipping.`);
          return { name: db.name, previousSid: 0, newSid: 0, skippedCount: 0, success: true };
        }

        // 读取当前游标
        const currentSetting = settings.find(s => s.id === cursorKey);
        const previousSid = currentSetting ? parseInt(currentSetting.value) : 0;
        const skippedCount = Math.max(0, maxSid - previousSid);

        const sidStr = maxSid.toString();

        // 更新游标
        const cursorExists = await prisma.setting.findUnique({ where: { id: cursorKey } });
        if (cursorExists) {
          await prisma.setting.update({ where: { id: cursorKey }, data: { value: sidStr } });
        } else {
          await prisma.setting.create({ data: { id: cursorKey, value: sidStr } });
        }

        // 写入跳过地板（管理员专属键，Worker 不写）
        const floorExists = await prisma.setting.findUnique({ where: { id: skipFloorKey } });
        if (floorExists) {
          await prisma.setting.update({ where: { id: skipFloorKey }, data: { value: sidStr } });
        } else {
          await prisma.setting.create({ data: { id: skipFloorKey, value: sidStr } });
        }

        console.log(`[Admin] Queue skip: ${db.name} previousSid=${previousSid}, maxSid=${maxSid}, skipped≈${skippedCount}`);
        return { name: db.name, previousSid, newSid: maxSid, skippedCount, success: true };
      } catch (err: any) {
        console.error(`[QueueSkip] ${db.name} failed:`, err.message);
        return { name: db.name, previousSid: 0, newSid: 0, skippedCount: 0, success: false, error: err.message };
      } finally {
        if (connection) {
          await connection.end().catch(() => {});
        }
      }
    });

    const promiseResults = await Promise.all(promises);

    const failedDbs = promiseResults.filter(r => !r.success);
    if (failedDbs.length > 0) {
      const failedNames = failedDbs.map(r => r.name).join(', ');
      return NextResponse.json(
        { success: false, error: `部分数据库连接失败，无法跳过：${failedNames}。` },
        { status: 500 }
      );
    }

    const totalSkipped = promiseResults.reduce((sum, r) => sum + r.skippedCount, 0);

    return NextResponse.json({
      success: true,
      data: {
        databases: promiseResults,
        totalSkipped,
      },
    });
  } catch (error: any) {
    console.error('[Admin] Queue skip failed:', error);
    return NextResponse.json(
      { success: false, error: error.message || '操作失败，请检查源库连接' },
      { status: 500 }
    );
  }
}
