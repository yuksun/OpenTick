// OpenTick v1.0.0 PM2 生产进程配置
// 用途：统一管理 Web 服务和后台 Worker 进程
// 部署：将此文件放在项目根目录，执行 `pm2 start ecosystem.config.js`
module.exports = {
  apps: [
    {
      // Next.js Web 主服务
      name: "OpenTick-Web",
      script: "node_modules/next/dist/bin/next",
      args: "start -p 3000",
      cwd: "./",
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: "1G",
      env: {
        NODE_ENV: "production",
        PORT: 3000,
      },
      // NOTE: 日志按日期分割，保留 30 天，方便排查线上问题
      log_date_format: "YYYY-MM-DD HH:mm:ss",
      error_file: "./logs/web-error.log",
      out_file: "./logs/web-out.log",
      merge_logs: true,
    },
    {
      // 资讯同步 Worker（后台常驻，定时拉取原始资讯数据）
      name: "OpenTick-Worker-Sync",
      script: "npx",
      args: "tsx src/worker/sync.ts",
      cwd: "./",
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: "512M",
      env: {
        NODE_ENV: "production",
      },
      log_date_format: "YYYY-MM-DD HH:mm:ss",
      error_file: "./logs/worker-sync-error.log",
      out_file: "./logs/worker-sync-out.log",
      merge_logs: true,
    },
    {
      // 简报生成 Worker（后台常驻，AI 生成市场简报）
      name: "OpenTick-Worker-Brief",
      script: "npx",
      args: "tsx src/worker/brief_worker.ts",
      cwd: "./",
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: "512M",
      env: {
        NODE_ENV: "production",
      },
      log_date_format: "YYYY-MM-DD HH:mm:ss",
      error_file: "./logs/worker-brief-error.log",
      out_file: "./logs/worker-brief-out.log",
      merge_logs: true,
    },
  ],
};
