import { PrismaClient } from "@prisma/client";

const globalForPrisma = global as unknown as { prisma: PrismaClient };

// NOTE: 开发和生产都应复用同一 PrismaClient 实例，避免连接池耗尽
// 原来仅在开发环境缓存的逻辑是错误的，生产下每次请求 new PrismaClient 反而会导致连接数不受控
export const prisma = globalForPrisma.prisma || new PrismaClient();

globalForPrisma.prisma = prisma;
