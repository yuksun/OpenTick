import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const settings = await prisma.setting.findMany({
      where: {
        id: {
          in: [
            'app_logo_url', 'app_name', 'app_name_image_url', 'app_name_font', 'app_name_size', 'app_name_color',
            'app_desc', 'app_desc_font', 'app_desc_size', 'app_desc_color', 'app_about_text', 'vip_benefits_json'
          ]
        }
      }
    });

    const config = settings.reduce((acc: any, setting) => {
      acc[setting.id] = setting.value;
      return acc;
    }, {});

    return NextResponse.json({
      success: true,
      data: {
        app_logo_url: config.app_logo_url || "",
        app_name: config.app_name || "",
        app_name_image_url: config.app_name_image_url || "",
        app_name_font: config.app_name_font || "",
        app_name_size: config.app_name_size || "",
        app_name_color: config.app_name_color || "",
        app_desc: config.app_desc || "",
        app_desc_font: config.app_desc_font || "",
        app_desc_size: config.app_desc_size || "",
        app_desc_color: config.app_desc_color || "",
        app_about_text: config.app_about_text || "",
        vip_benefits_json: config.vip_benefits_json || "",
      }
    });
  } catch (error) {
    return NextResponse.json({ success: false, error: String(error) }, { status: 500 });
  }
}
