import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function POST(req: Request) {
  try {
    const { ad_frequency } = await req.json();
    if (ad_frequency !== undefined) {
      await prisma.setting.upsert({
        where: { id: "ad_frequency" },
        update: { value: String(ad_frequency) },
        create: { id: "ad_frequency", value: String(ad_frequency) },
      });
    }
    return NextResponse.json({ success: true });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
