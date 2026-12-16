# Вэб ба утасны боломж: харьцуулалт

Вэбийн цэс (`admin-web/src/components/layout/navigation.ts`)-ийн хуудас бүрийг утасны апп-ын
(`mobile-flutter/lib/screens/`) дэлгэцтэй харьцуулав. «Шинэ» гэсэн мөр энэ өөрчлөлтөөр нэмэгдсэн.

| Вэбийн хуудас | Утсанд | Утасны дэлгэц |
|---|---|---|
| /dashboard (Өнөөдөр) | Байгаа | today_screen.dart |
| /goals | Байгаа | goals_screen.dart |
| /calendar | Байгаа | calendar_screen.dart |
| /notes | Байгаа | notes_screen.dart |
| /tasks | Байгаа | tasks_screen.dart, new_task_sheet.dart |
| /projects, /plan | **Шинэ** | projects_screen.dart (төсөл → үе шат → алхам, зөвхөн харах) |
| /huddle | **Шинэ** | huddle_screen.dart (ажил ба санааны хэсэг; 5S, аудит, check-in нь вэбд) |
| /requests | Байгаа → **Шинэ** | requests_screen.dart (надад ирсэн), my_requests_screen.dart (миний гаргасан, буцааж авах, ур чадвар хүсэх) |
| /gemba | Байгаа | gemba_screen.dart |
| /work-logs | Байгаа | work_log_screen.dart |
| /weekly | Байгаа | weekly_checkin_screen.dart |
| /fives | Байгаа | five_s_screen.dart, five_s_walk_screen.dart, scan_label_screen.dart |
| /ideas | Байгаа | ideas_screen.dart |
| /organization | Байгаа | org_screen.dart, team_workload_screen.dart |
| /notifications | Байгаа | inbox_screen.dart |
| /monitoring | Байгаа | monitoring_screen.dart |
| /usability | Байгаа | sus_screen.dart |
| /history | Хэсэгчлэн | profile_screen.dart → history_section.dart |
| /badges, /progress | Байхгүй | — |
| /skills, /performance, /development, /pay | Байхгүй | профайлд гэрчилгээ, CV л бий |
| /audit-insights, /audit-templates, /assessments, /responses | Байхгүй | 5S аудитыг утсаар явуулна; загвар, дүн шинжилгээ вэбд |
| /reports, /reports/period, /analytics, /hr-analytics, /expenses | Байхгүй | тайлан, шинжилгээ: том дэлгэцийн ажил |
| /users, /departments, /setup, /settings, /organizations, /admin, /audit | Байхгүй | удирдлагын тохиргоо: вэбд үлдэнэ |
| /help, /feedback | Байхгүй | — |

**Сонголтын үндэслэл.** Ажилтан өдөр бүр хардаг боловч утсанд байгаагүй гурвыг нэмэв: төсөл дэх
өөрийн алхам (юу дараа нь, юу хүлээж байна), өглөөний хурлын самбар, өөрийн гаргасан хүсэлтийн
байдал. Гурвуулаа «Өнөөдөр» дэлгэцийн shortcut мөрөнд байна. Тайлан ба тохиргооны хуудсуудыг
зориуд вэбд үлдээв.
