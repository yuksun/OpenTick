import { NextResponse, NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic"; // 强制禁用缓存

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const cursorStr = searchParams.get("cursor");
    const limitStr = searchParams.get("limit");
    const filter = searchParams.get("filter") || "all";
    const userIdStr = searchParams.get("userId");
    
    const limit = limitStr ? parseInt(limitStr) : 20;
    
    let queryOptions: any = {
      take: limit + 1, // 多取一条来判断是否有下一页
      orderBy: { createdAt: "desc" },
    };

    if (cursorStr) {
      queryOptions.cursor = { id: parseInt(cursorStr) };
      queryOptions.skip = 1; // 跳过当前这个 cursor
    }

    const typeStr = searchParams.get("type");
    let whereClause: any = {};

    if (filter === "all" || filter === "followed") {
      if (typeStr === 'neutral') {
        whereClause.impact = { in: ['中性'] };
      } else {
        // NOTE: 同时过滤真中性和 AI 失败标记（__AI_FAILED__）
        // 两者都不推送给用户，但在 DB 中保持区分，便于数据质量统计
        whereClause.impact = { notIn: ['中性', '__AI_FAILED__'] };
      }
    } else {
      // 当 filter 是具体实体时，不使用全局 impact 过滤，因为整体可能是利好，但该实体视角可能是中性
      // 这里先不过滤全局 impact，之后在内存中按 entitySentiments 过滤
      whereClause.impact = { notIn: ['__AI_FAILED__'] };
    }

    // NOTE: 提前查询用户信息和订阅关系，避免后续广告逻辑中重复查询
    let isVIP = false;
    let userSubs: any[] = [];
    if (userIdStr) {
      const userId = parseInt(userIdStr);
      const [user, subs] = await Promise.all([
        prisma.user.findUnique({ where: { id: userId } }),
        prisma.subscription.findMany({ where: { userId }, orderBy: { createdAt: 'asc' } }),
      ]);
      isVIP = !!(user?.isVIP && (!user.vipExpireAt || new Date(user.vipExpireAt) > new Date()));
      
      // 核心修复：如果是已过期 VIP 或免费用户，但由于历史原因数据库存了多条订阅记录，
      // 在拉取新闻时强制将其权益降级为只能接收第一条关注标的的信息。
      userSubs = isVIP ? subs : subs.slice(0, 1);
    }

    if (filter === "followed" && userIdStr) {
       // 用户关注的新闻（复用上方已查询的 userSubs）
       if (userSubs.length > 0) {
         // 只要包含其中一个关键词就算
         const conditions = userSubs.map(sub => {
           const target = sub.targetId;
           if (sub.type === "STOCK") {
             return {
               OR: [
                 { matchedStocks: { contains: `"${target}"` } },
                 { title: { contains: target } },
                 { content: { contains: target } }
               ]
             };
           } else {
             return {
               OR: [
                 { matchedIndustry: { contains: `"${target}"` } },
                 { title: { contains: target } },
                 { content: { contains: target } }
               ]
             };
           }
         });
         whereClause.AND = [{ OR: conditions }];
       } else {
         // 用户没有任何关注，返回空
         return NextResponse.json({ data: [], nextCursor: null });
       }
    } else if (filter !== "all") {
       // 按具体关键词过滤 (增加引号精确匹配 JSON 数组内的元素，防止"科技"误匹配"科技农业")
       whereClause.AND = [
         {
           OR: [
             { matchedStocks: { contains: `"${filter}"` } },
             { matchedIndustry: { contains: `"${filter}"` } },
             { title: { contains: filter } },
             { content: { contains: filter } }
           ]
         }
       ];
    }

    queryOptions.where = whereClause;

    let finalData: any[] = [];
    let nextCursor: number | null = null;
    let currentCursor = cursorStr ? parseInt(cursorStr) : undefined;
    let hasMore = true;

    while (finalData.length < limit && hasMore) {
      if (currentCursor) {
        queryOptions.cursor = { id: currentCursor };
        queryOptions.skip = 1;
      }

      const newsList = await prisma.news.findMany(queryOptions);

      if (newsList.length === 0) {
        hasMore = false;
        break;
      }

      for (const item of newsList) {
        let keep = true;
        
        // 如果有具体的实体 filter，则需要检查实体视角的情感
        if (filter !== "all" && filter !== "followed") {
          let entitySentiment = null;
          try {
            const entitySentiments = JSON.parse(item.entitySentiments || '{}');
            const q = filter.trim();
            // 精确匹配优先
            if (entitySentiments[q]) {
              entitySentiment = entitySentiments[q];
            } else {
              // 模糊匹配
              for (const key of Object.keys(entitySentiments)) {
                if (key.includes(q) || q.includes(key)) {
                  entitySentiment = entitySentiments[key];
                  break;
                }
              }
            }
          } catch (e) {}

          const effectiveImpact = entitySentiment ? entitySentiment.impact : item.impact;
          
          if (typeStr === 'neutral') {
            if (effectiveImpact !== '中性') keep = false;
          } else {
            // important 核心动态
            if (effectiveImpact === '中性') keep = false;
          }
        }

        if (keep) {
          finalData.push(item);
        }

        if (finalData.length === limit) {
          // 如果当前批次还没遍历完，说明这批还有剩余，下一个就是 nextCursor
          if (item !== newsList[newsList.length - 1]) {
            nextCursor = item.id;
          }
          break;
        }
      }

      if (finalData.length < limit) {
        // 这批数据看完了，但数量不够，设置 cursor 为这批最后一个继续拉
        if (newsList.length < queryOptions.take) {
          // 数据库里已经没有更多了
          hasMore = false;
        } else {
          currentCursor = newsList[newsList.length - 1].id;
        }
      } else if (!nextCursor && newsList.length === queryOptions.take) {
        // 如果 finalData 满了，但没有在遍历中途结束（即正好是这批的最后一个）
        // 且数据库里可能还有，把最后一个作为 nextCursor
        nextCursor = newsList[newsList.length - 1].id;
      }
    }

    if (!isVIP && finalData.length > 0) {
      // 免费用户，注入广告
      const ads = await prisma.advertisement.findMany({ where: { isActive: true } });
      if (ads.length > 0) {
        // 根据关注匹配广告
        const matchedAds = ads.filter(ad => {
          let targetStocks = [];
          let targetIndustries = [];
          try { targetStocks = JSON.parse(ad.targetStocks || "[]"); } catch {}
          try { targetIndustries = JSON.parse(ad.targetIndustries || "[]"); } catch {}
          
          if (targetStocks.length === 0 && targetIndustries.length === 0) return true; // 全局广告
          
          for (const sub of userSubs) {
            if (sub.type === "STOCK" && targetStocks.includes(sub.targetId)) return true;
            if (sub.type === "INDUSTRY" && targetIndustries.includes(sub.targetId)) return true;
          }
          return false;
        });

        const pool = matchedAds.length > 0 ? matchedAds : ads; // fallback to all ads if no match

        // 读取展示频率配置
        const freqSetting = await prisma.setting.findUnique({ where: { id: "ad_frequency" } });
        const freq = freqSetting ? parseInt(freqSetting.value) || 5 : 5;

        const injectedData = [];
        for (let i = 0; i < finalData.length; i++) {
          injectedData.push(finalData[i]);
          if ((i + 1) % freq === 0) {
            // 使用当前资讯的 ID 来确定性地选择广告，保证每次请求相同的资讯时，附带的广告也是相同的
            const currentNewsId = finalData[i].id || 0;
            const adIndex = currentNewsId % pool.length;
            const selectedAd = pool[adIndex];
            
            injectedData.push({
              ...selectedAd,
              type: "ad",
              _adKey: `ad_${selectedAd.id}_after_${currentNewsId}`
            });
          }
        }
        finalData = injectedData;
      }
    }

    return NextResponse.json({ data: finalData, nextCursor });
  } catch (error: any) {
    console.error("GET /api/news Error:", error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
