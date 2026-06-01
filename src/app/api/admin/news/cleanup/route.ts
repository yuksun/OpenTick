import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function POST(request: Request) {
  try {
    const data = await request.json();
    const { mode, value } = data;

    let deletedCount = 0;

    if (mode === "beforeDate") {
      const date = new Date(value);
      if (isNaN(date.getTime())) {
        return NextResponse.json({ error: "无效的日期格式" }, { status: 400 });
      }
      
      const res = await prisma.news.deleteMany({
        where: {
          publishTime: {
            lt: date
          }
        }
      });
      deletedCount = res.count;
    } else if (mode === "keepLatest") {
      const keepCount = parseInt(value, 10);
      if (isNaN(keepCount) || keepCount < 0) {
        return NextResponse.json({ error: "无效的保留数量" }, { status: 400 });
      }

      // 获取当前总数以避免不必要的删除操作
      const totalCount = await prisma.news.count();
      if (totalCount > keepCount) {
        // 先查询需要保留的最小边界值（按发布时间和ID降序，跳过keepCount，取第一个）
        const thresholdItems = await prisma.news.findMany({
          orderBy: [{ publishTime: 'desc' }, { id: 'desc' }],
          skip: keepCount,
          select: { id: true },
        });
        
        // 分批删除以防 ID 过多导致查询过大
        const idsToDelete = thresholdItems.map(item => item.id);
        const chunkSize = 5000;
        
        for (let i = 0; i < idsToDelete.length; i += chunkSize) {
          const chunk = idsToDelete.slice(i, i + chunkSize);
          const res = await prisma.news.deleteMany({
            where: {
              id: { in: chunk }
            }
          });
          deletedCount += res.count;
        }
      }
    } else {
      return NextResponse.json({ error: "不支持的清理模式" }, { status: 400 });
    }

    return NextResponse.json({ success: true, deletedCount });
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
