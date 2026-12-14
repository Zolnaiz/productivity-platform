# Дипломын ажил

**Байгууллагын бүтээмжийг дэмжих платформ хөгжүүлэлт** — Б.Билгүүн (B190910014),
удирдагч доктор (Ph.D), дэд профессор Г.Ганчимэг. ШУТИС-МХТС, Компьютерийн ухааны тэнхим,
Программ хангамжийн инженерчлэл, 2026.

| Хавтас | Юу байгаа |
|---|---|
| `latex/` | Дипломын бичвэр (MUST-Thesis загвар). Overleaf-ийн төсөлтэй ижил. `main.tex`-ээс эхэлнэ. |
| `latex/Figures/` | Бүх зураг, диаграм — скриптээр үүсгэсэн ба дэлгэцийн зургууд. Бичвэр, илтгэл хоёулаа эндээс авна. |
| `scripts/` | Диаграм (`make_figures.py`, `make_uml.py`), туршилт ба хэмжилтийн график (`make_charts.py`), судалгаа ба SUS асуулгын хавсралт, маягт, үр дүн (`make_survey.py`), илтгэл (`build_slides.py`, `build_slides2.py`, `build_slides3.py`, нийтлэг загвар `slides_kit.py`), даалгаврын маягт (`fill_task_form.py`). |
| `output/` | Гаралт: `Uzleg1_iltgel.pptx/.pdf`, `Uzleg2_iltgel.pptx/.pdf`, `Diplom_daalgavar.docx/.pdf`. Git-д ордоггүй. |
| `Uzleg2_beltgel.md` | II үзлэгийн бэлтгэл: одоогийн төлөв, үзлэгээс өмнө хийх ажил, демо, гарч болох асуулт. |
| `materials/` | Сургуулийн материал: журам А/55, үзлэгийн хуваарь, LaTeX загвар, даалгаврын маягт, жишээ диплом, жишээ илтгэл. Git-д ордоггүй. |

## Үзлэгийн хуваарь (2026 намар)

| Үе шат | Огноо | Шаардлага |
|---|---|---|
| Үзлэг 1 | 09-30 | Онол, аргазүй, шинжилгээ, шаардлага, use-case, архитектур, алгоритм, ном зүй |
| Үзлэг 2 | 11-03..05 | Алгоритмын кодчилол, шинжилгээ, туршилт, үр дүн |
| Үзлэг 3 | 12-02, 03 | Хөгжүүлэлт, туршилт, үр дүн, дүгнэлт, хавсралт |
| Урьдчилсан хамгаалалт | 12-28 | Илтгэл, диплом (хэвлэмэл), туршилтын программ |

Хуулбарлалт 30%-иас хэтрэхгүй (журам А/55, 4.2.4).

## Дахин үүсгэх

```
python scripts/make_figures.py
python scripts/make_uml.py
python scripts/build_slides.py
python scripts/make_charts.py
python scripts/build_slides2.py
python scripts/make_survey.py appendix
python scripts/make_survey.py form
python scripts/fill_task_form.py
```

`make_charts.py`, `build_slides2.py` хоёр тестийн тоо, хугацааны хэмжилтийг `docs/RESULTS.md`, `docs/benchmark-results*.json`-оос уншина. Backend-д `npm run results`, `npm run bench`-ийг дахин ажиллуулсны дараа энэ хоёрыг дахин ажиллуулна. `python-pptx`, `matplotlib`, `Pillow` хэрэгтэй.

## Үлдсэн ажил

- Зөвлөгч, шүүмжлэгч багшийн нэр (`latex/main.tex`)
- Хэрэглэгчийн судалгаа (1.4) — асуулга бэлэн (Хавсралт A, `output/survey_form.txt`); Google Forms-оор илгээж, хариуг `python scripts/make_survey.py results хариу.csv`-ээр нэгтгэнэ
- Урьдчилсан хамгаалалт (12.28): илтгэл `python scripts/build_slides4.py`, бэлтгэл `Urdchilsan_hamgaalalt_beltgel.md`
- Эдийн засгийн тооцооны таамаглалыг бодит тоогоор солих (4-р бүлэг)
- Туршилтын ажиллагаа, SUS үнэлгээ (K1–K7-ийн бодит утга) — `Appendices/summary.tex`-ийн TODO
