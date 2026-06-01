import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('开始清理测试数据和资讯数据...');

  // 1. 清理所有资讯数据
  await prisma.news.deleteMany({});
  console.log('✅ 已清理 News (资讯数据)');

  // 2. 清理 AI 反馈
  await prisma.aiFeedback.deleteMany({});
  console.log('✅ 已清理 AiFeedback (AI 判定反馈)');

  // 3. 清理测试用户产生的简报
  await prisma.marketBrief.deleteMany({});
  console.log('✅ 已清理 MarketBrief (市场简报)');

  // 4. 清理短信验证码记录
  await prisma.smsCode.deleteMany({});
  console.log('✅ 已清理 SmsCode (短信验证码)');

  // 5. 清理微信登录状态
  await prisma.wechatState.deleteMany({});
  console.log('✅ 已清理 WechatState (微信登录状态)');

  // 6. （可选）清理测试用户，正式上线前一般需要清空所有测试用户，只保留管理员
  // 注意：如果您的系统有管理员角色表或者 flag，请在这里加上条件，避免删除管理员。
  // 这里默认清空所有用户，如果您需要保留特定用户，请修改这里。
  await prisma.subscription.deleteMany({});
  console.log('✅ 已清理 Subscription (用户订阅数据)');
  
  await prisma.user.deleteMany({});
  console.log('✅ 已清理 User (用户数据，请确保上线前重新注册超级管理员)');

  console.log('🎉 生产环境数据清理完成，数据库已准备好迎接 v1.0.0 正式上线！');
}

main()
  .catch((e) => {
    console.error('清理失败:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
