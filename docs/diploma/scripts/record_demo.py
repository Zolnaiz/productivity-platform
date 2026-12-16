# -*- coding: utf-8 -*-
"""Демо видеоны вэб хэсгийг Playwright-аар бичнэ: python scripts/record_demo.py

Сценари: Demo_video_tsenarii.md (1–9-р зураг авалт). Локал dev орчин (вэб http://127.0.0.1:3001, API нь
pp_demo сантай) асаалттай байх ёстой — production-д хэзээ ч бүү ажиллуул. Зураг авалт бүрт доод талд монгол
хадмал гарна. Гаралт: output/Demo_web_menejer_v2.webm (1280×720).

Орчны хувьсагч: DEMO_URL (анхдагч http://127.0.0.1:3001), DEMO_EMAIL, DEMO_PASSWORD (seed-ийн туршилтын
бүртгэл, Uzleg2_beltgel.md 6-р хэсэг).
"""
import os
import shutil
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))  # docs/diploma
OUT = os.path.join(HERE, 'output', 'Demo_web_menejer_v3.webm')
URL = os.environ.get('DEMO_URL', 'http://127.0.0.1:3001').rstrip('/')
EMAIL = os.environ.get('DEMO_EMAIL', 'owner@example.com')
PASSWORD = os.environ.get('DEMO_PASSWORD', 'Password123')

# Production-ийн порт эсвэл гадаад хаяг руу бичлэг хийхээс сэргийлнэ.
host = urlparse(URL)
assert host.hostname in ('127.0.0.1', 'localhost') and host.port not in (3100, 3101), 'Зөвхөн локал dev орчин'

CAPTION_JS = """text => {
  let box = document.getElementById('demo-caption');
  if (!box) {
    box = document.createElement('div');
    box.id = 'demo-caption';
    box.style.cssText = 'position:fixed;left:50%;bottom:28px;transform:translateX(-50%);z-index:99999;' +
      'max-width:1080px;padding:12px 22px;border-radius:10px;background:rgba(15,23,42,.86);color:#fff;' +
      'font:600 22px/1.35 system-ui,sans-serif;text-align:center;pointer-events:none';
    document.body.appendChild(box);
  }
  box.textContent = text;
}"""


def caption(page, text, seconds):
    page.evaluate(CAPTION_JS, text)
    page.wait_for_timeout(int(seconds * 1000))


def visit(page, path, text, seconds, scroll=0):
    """Хуудсыг нээж, хадмал харуулж, шаардлагатай бол аажмаар доош гүйлгэнэ."""
    page.goto(URL + path)
    page.wait_for_load_state('networkidle')
    caption(page, text, seconds / 2 if scroll else seconds)
    for _ in range(scroll):
        page.mouse.wheel(0, 320)
        page.wait_for_timeout(int(seconds * 500 / scroll))


def main():
    tmp = os.path.join(HERE, 'output', '_video')
    shutil.rmtree(tmp, ignore_errors=True)
    with sync_playwright() as p:
        browser = p.chromium.launch()
        context = browser.new_context(viewport={'width': 1280, 'height': 720}, locale='mn-MN',
                                      record_video_dir=tmp, record_video_size={'width': 1280, 'height': 720})
        page = context.new_page()

        # 1. Нэвтрэх
        page.goto(URL + '/login')
        page.wait_for_load_state('networkidle')
        caption(page, 'Байгууллагын бүтээмжийг дэмжих платформ — менежерээр нэвтэрье (демо өгөгдөл)', 3)
        page.locator('input[type="email"]').fill(EMAIL)
        page.locator('input[type="password"]').fill(PASSWORD)
        page.locator('button[type="submit"]').click()
        page.wait_for_url(lambda url: '/login' not in url, timeout=20000)
        page.wait_for_load_state('networkidle')

        # 2. Миний өдөр
        visit(page, '/dashboard', 'Миний өдөр: өнөөдрийн ажил, хоцорсон ажил, мэдэгдэл нэг дор (демо)', 12, scroll=2)

        # 3. Ажил үүсгэж ажилтанд хуваарилах
        visit(page, '/tasks', 'Ажил: менежер ажлыг хариуцагч, хугацаатай үүсгэж хуваарилна', 6)
        try:
            page.get_by_role('button', name='Шинэ ажил').first.click()
            page.wait_for_timeout(800)
            dialog = page.get_by_role('dialog')
            dialog.get_by_label('Ажлын нэр').fill('A02 агуулахын тавиурыг шошголох (демо)')
            page.wait_for_timeout(600)
            assignee = dialog.get_by_label('Хариуцагч')
            options = assignee.locator('option').all_inner_texts()
            pick = next((o for o in options if 'Тэмүүлэн' in o), None)
            if pick:
                assignee.select_option(label=pick)
            caption(page, 'Хариуцагчийг сонгоход систем түүний ачааллыг шалгана', 4)
            dialog.locator('button[type="submit"]').click()
            page.wait_for_timeout(1500)
            if page.get_by_role('dialog').count():  # ачааллын анхааруулга → «Тэгсэн ч оноох»
                page.get_by_role('dialog').locator('button[type="submit"]').click()
                page.wait_for_timeout(1500)
            caption(page, 'Шинэ ажил жагсаалтад нэмэгдэж, ажилтны утсанд мэдэгдэл очно', 6)
        except Exception as exc:  # бичлэгийг тасалдуулахгүй
            print('tasks:', exc)
            page.keyboard.press('Escape')

        # 4. Өдрийн зорилго
        visit(page, '/goals', 'Өдрийн зорилго: өнөөдөр юуг дуусгахаа тэмдэглэж, биелэлтээ хянана', 4)
        try:
            page.get_by_label('Зорилтын нэр').first.fill('5S аудитын засах ажлыг хаах (демо)')
            page.wait_for_timeout(600)
            page.get_by_role('button', name='Зорилт нэмэх').click()
            page.wait_for_timeout(1500)
        except Exception as exc:
            print('goals:', exc)
        caption(page, 'Дуусаагүй зорилго дараагийн өдөр рүү шилжинэ', 6)

        # 5. Календарь
        visit(page, '/calendar', 'Календарь: ажил, төслийн хугацааг огноогоор нь дараалан харна', 12, scroll=1)

        # 6–8. 5S, аудит, санаа
        visit(page, '/huddle', 'Өглөөний хурал: багийн эрсдэлтэй ажил, 5S, Gemba нэг дэлгэцэд', 12, scroll=2)
        visit(page, '/fives', '5S: талбайн зураг, бүсийн хариуцагч, стандарт, QR шошго', 16, scroll=2)
        visit(page, '/audit-insights', 'Аудит 85%-иас доош бол засах ажил автоматаар; дараагийн аудит батална (PDCA)',
              12, scroll=2)
        visit(page, '/ideas', 'Сайжруулалтын санаа: менежер хянаж, батлагдсанаас ажил үүснэ', 8, scroll=1)

        # 9–10. Тайлан
        visit(page, '/reports', 'Сарын тайлан бүртгэлээс автоматаар: K1–K6 ба нотлох жагсаалт (демо өгөгдөл)',
              20, scroll=4)
        visit(page, '/history', 'Хаасан сар өөрчлөгдөхгүй; дахин нээхэд шалтгаан, түүх хадгалагдана', 8)
        caption(page, 'Үргэлжлэл: гар утасны апп — ажилтан, сүлжээгүй горим (демо)', 4)

        video = page.video
        context.close()
        browser.close()
        os.makedirs(os.path.dirname(OUT), exist_ok=True)
        shutil.move(video.path(), OUT)
    shutil.rmtree(tmp, ignore_errors=True)
    print(OUT)


if __name__ == '__main__':
    main()
