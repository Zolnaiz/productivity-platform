# Сервер ажиллуулах заавар

Систем ажиллаж эхэлснээс хойш хийх зүйлс. Анх суулгах нь [DEPLOY.md](DEPLOY.md), сэргээх командууд нь
[POSTGRES_BACKUP_RESTORE.md](POSTGRES_BACKUP_RESTORE.md)-д.

Командуудыг төслийн үндсэн хавтаснаас PowerShell-ээр ажиллуулна. Доорх `pp` нь энэ товчлол:

```powershell
function pp { docker compose --env-file .env.production -f docker-compose.prod.yml -p productivity-prod @args }
```

## 0. Домэйн, и-мэйл тавих

Кодод биш, зөвхөн `.env.production`-д бичнэ. Дараалал чухал:

1. **DNS** (cPanel → Zone Editor): дэд домэйнд (жишээ нь `buteemj`) `A` бичлэг нэмж, серверийн нийтийн IP-г заана. Бусад
   бичлэгт хүрэхгүй. Серверийн 80, 443 порт гаднаас нээлттэй байх ёстой.
2. **Домэйн:** `DOMAIN=buteemj.mpo.mn`, `COMPOSE_PROFILES=https,backup`, `BIND_ADDRESS=127.0.0.1`. HTTPS гэрчилгээг
   систем өөрөө авч, сунгана. Нийтийн IP-гүй сервер бол `https`-ийг хасаж, туннель эсвэл байгууллагын proxy ашиглана.
3. **И-мэйл** (cPanel → Email Accounts): `noreply@mpo.mn` хайрцаг үүсгэнэ. **Connect Devices** хэсэгт бичсэн сервер,
   портыг `SMTP_HOST`, `SMTP_PORT`-д, нууц үгийг `SMTP_PASSWORD`-д бичиж, `MAIL_TRANSPORT=smtp` болгоно.
   Нууц үгэнд `$` байвал `$$` гэж, эсвэл бүхэлд нь дан хашилтад (`'...'`) бичнэ.
4. `pp up -d --wait`, дараа нь туршилтын и-мэйл илгээнэ. Алдаа гарвал аль тохиргоог шалгахыг хэлнэ:

   ```powershell
   pp exec backend node dist/cli/mail-test таны@хаяг.mn
   ```

   Үүнээс хойш байгууллагын эзэнд хаягаа баталгаажуулахыг сануулж, захидал илгээнэ. Баталгаажуулаагүй ч ажиллаж болно.

## 1. Тогтмол шалгах

| Хэзээ | Юу | Яаж |
|---|---|---|
| Өдөр бүр өөрөө | Нөөц сэргээгдэж байгаа эсэх | `backups/last-check.txt`; алдаа нь `ALERT_WEBHOOK_URL` руу очно |
| Минут бүр өөрөө | Backend хариулж байгаа эсэх | `watchdog` мөн тэр хаяг руу мэдэгдэнэ |
| 7 хоногт | Дискний зай, контейнерийн төлөв | `docker system df`, `pp ps` |
| Сард | Нөөцийн хоёр дахь хуулбар үнэхээр байгаа эсэх | NAS-ын хавтсыг (§6) өөрийг нь нээж, сүүлийн өдрийн файлыг харна |

`ALERT_WEBHOOK_URL` хоосон бол анхааруулга зөвхөн логт бичигдэж, хэнд ч очихгүй. Серверийн машин өөрөө унтарвал
`watchdog` ч унтарна: гаднаас `/api/health`-ийг шалгадаг үйлчилгээ тусад нь хэрэгтэй.

## 2. Шинэ хувилбар гаргах

1. Нөөцөө яг одоо авч, сэргээгдэхийг нь шалгана (`backup` profile асаалттай байх ёстой):

   ```powershell
   pp exec backup /backup.sh
   ```

   ```powershell
   pp exec backup-check sh /usr/local/bin/verify-backup.sh
   ```

2. Одоогийн хувилбарыг хадгална. Буцах шаардлага гарвал энэ хэрэг болно:

   ```powershell
   docker tag productivity-prod-backend productivity-prod-backend:previous
   ```

   ```powershell
   docker tag productivity-prod-admin-web productivity-prod-admin-web:previous
   ```

3. Шинэ кодоо татаад угсарч, асаана. Өгөгдлийн сангийн өөрчлөлт асахдаа өөрөө хийгдэнэ:

   ```powershell
   pp build
   ```

   ```powershell
   pp up -d --wait
   ```

4. Нэвтэрч, нэг ажил нээж үзнэ. `/api/version` шинэ хувилбарыг харуулна.

### Буцаах

```powershell
docker tag productivity-prod-backend:previous productivity-prod-backend
```

```powershell
docker tag productivity-prod-admin-web:previous productivity-prod-admin-web
```

```powershell
pp up -d --no-build --wait
```

Энэ нь зөвхөн програмыг буцаана, өгөгдлийн санг биш. Шинэ хувилбарын migration багана, хүснэгт нэмсэн төдий бол хуучин
програм түүн дээр ажиллана. Багана устгасан, утга хувиргасан бол 1-р алхмын нөөцийг сэргээх хэрэгтэй бөгөөд түүнээс
хойших бичлэг алдагдана. Тиймээс гаргахын өмнө `backend/src/migrations`-ийн шинэ файлуудыг харна.

## 3. Эвдэрсэн үед

Эхлээд `pp ps`, дараа нь `pp logs --tail 100 backend`.

| Шинж | Магадлалтай шалтгаан | Хийх зүйл |
|---|---|---|
| Вэб нээгдэхгүй | Машин, сүлжээ, домэйн | Сервер дээрээс өөрөөс нь нээж үзнэ. Нээгдвэл асуудал гадна талд. |
| Вэб нээгдэнэ, нэвтрэхэд алдаа | Backend унасан | `pp logs --tail 100 backend`, `pp restart backend` |
| `/api/health` 503 | Өгөгдлийн сан | `pp logs --tail 100 postgres`; диск дүүрсэн эсэх |
| Backend асаад л унтарна | `.env.production`-ийн утга, migration | Логийн эхний алдаанд аль тохиргоо болохыг бичдэг |
| Зураг нээгдэхгүй | Файлын хадгалалт | Вэбээс **Тохиргоо → Файлуудыг шалгах** |
| Нэг байгууллага л нэвтэрч чадахгүй | Түр хаагдсан | Доорх §4-ийн `list` |

Хэрэглэгч алдааны дугаар хэлбэл түүгээр нь логоос хайна: `pp logs backend | Select-String "<дугаар>"`.

## 4. Байгууллагууд

```powershell
pp exec backend node dist/cli/organizations list
```

`suspend <id>` хаана, `resume <id>` нээнэ. Өгөгдөл устахгүй.

`owner <id> <и-мэйл>` нь тухайн байгууллагын идэвхтэй ажилтныг «Байгууллагын админ» болгоно. Энэ эрхийг вэбээс хэн ч
олгож чадахгүй тул админ нь ажлаас гарсан, эсвэл хандах боломжгүй болсон үед хэрэглэнэ. Хүсэлт үнэхээр тэр
байгууллагаас ирснийг өөр замаар баталгаажуулсны дараа л хийнэ. Өмнөх нь «Админ» болох бөгөөд шинэ админ түүнийг
хаах, эрхийг нь өөрчлөх боломжтой. Солилт тухайн байгууллагын «Үйлдлийн түүх»-эд бичигдэнэ:

```powershell
pp exec backend node dist/cli/organizations owner <id> <и-мэйл>
```

## 5. Нууц мэдээлэл алдагдсан үед

1. `.env.production`-ийн `JWT_SECRET`, `JWT_REFRESH_SECRET`-ийг шинээр үүсгэж `pp up -d backend`. Бүх хүн дахин нэвтэрнэ.
2. `DB_PASSWORD`-ийг солих бол PostgreSQL дотор ч солино: файлд дангаар нь өөрчилбөл backend холбогдож чадахгүй.
3. SMTP (Resend), `ALERT_WEBHOOK_URL`, `SENTRY_DSN`, `POSTHOG_KEY`-ийн түлхүүрийг тухайн үйлчилгээн дээр нь солино.

4. Ажилтан утсаа алдсан бол вэб дээрх **Миний бүртгэл → Бусад төхөөрөмжөөс гарах**-ыг өөрөө дарна. Нууц үгээ мэдэгдсэн
   байж болзошгүй бол нууц үгээ солино; аль аль нь бусад бүх төхөөрөмжийн нэвтрэлтийг дуусгаж, утасны мэдэгдлийг зогсооно.

## 6. Нөөцийн хоёр дахь хуулбар: ASUSTOR NAS

Өдөр бүр шалгагдсан нөөцийг (өгөгдлийн сан, хавсаргасан файл) NAS руу шифрлэсэн холболтоор хуулж, буцааж уншин тулгана.
NAS унтарсан, дүүрсэн, нууц үг солигдсон бол шалгалт «FAILED» болж, `ALERT_WEBHOOK_URL` руу мэдэгдэнэ.

**NAS дээр (ADM, админ эрхээр; цэсний нэр ADM-ийн хувилбараас хамаарч бага зэрэг өөр байж болно):**

1. **Services → SMB:** асаана. Дээд хувилбар (maximum protocol) нь **SMB 3** байна.
2. **Access Control → Local Users:** `platform-backup` хэрэглэгч үүсгэнэ. Админ бүлэгт оруулахгүй, нууц үг нь урт байна.
3. **Access Control → Shared Folders:** `platform-backup` хавтас үүсгэнэ. Эрх: зөвхөн энэ хэрэглэгч **Read & Write**,
   бусад нь **Deny**. Нөөцөд ажилтнуудын хувийн мэдээлэл бий.
4. Боломжтой бол энэ хавтсанд **Snapshot** асаана: серверт халдсан хүн NAS дахь хуулбарыг устгасан ч сэргээнэ.

**Сервер дээр**, `.env.production`-д:

```ini
BACKUP_NAS_SHARE=//192.168.1.10/platform-backup
BACKUP_NAS_DIR=/
BACKUP_NAS_USER=platform-backup
BACKUP_NAS_PASSWORD='...'
```

`backup` profile асаалттай байх ёстой. Дараа нь асааж, шууд шалгана:

```powershell
pp up -d --build --wait backup-check
```

```powershell
pp exec backup-check sh /usr/local/bin/verify-backup.sh
```

Сүүлчийн мөр `copied to the NAS and read back` гэж төгсвөл болсон. NAS дээр хавтсаа нээж, хоёр файлыг нүдээрээ харна.

**Сервер MPO-ийн сүлжээнээс гадна байвал** NAS-ын SMB портыг интернэтэд хэзээ ч нээхгүй. Сервер, NAS хоёрыг VPN-ээр
холбоно, эсвэл NAS өөрөө серверийн `backups/` хавтсыг SFTP/rsync-ээр татаж авахаар тохируулна.

**NAS-аас сэргээх:** File Explorer-ээр `\\192.168.1.10\platform-backup`-аас хамгийн сүүлийн `*.sql.gz`,
`attachments-*.tar.gz` хоёрыг серверийн `backups\last`, `backups\attachments` руу хуулаад
[POSTGRES_BACKUP_RESTORE.md](POSTGRES_BACKUP_RESTORE.md)-ийн командаар сэргээнэ.

## 7. Android аппын гарын үсгийн түлхүүр

Түлхүүр нь апп угсардаг notebook дээр, `C:\Users\<нэр>\productivity-keys` хавтсанд хоёр файлаар байна:
`release.jks` (түлхүүр), `key.properties` (нууц үг нь). Репод орохгүй. Шинэ компьютер дээр анх удаа л
`scripts\new-android-key.ps1`-ээр үүсгэнэ; байгаа түлхүүрийг скрипт хэзээ ч дарж бичихгүй.

Энэ түлхүүр алдагдвал утсан дээрх аппыг шинэчлэх боломжгүй болж, бүх хүн устгаад дахин суулгана. Тиймээс хоёр дахь
хуулбар заавал хэрэгтэй.

**NAS дээр хуулбарлах (нэг удаа):**

1. NAS дээр (ADM → **Access Control → Shared Folders**) `keys` нэртэй тусдаа хавтас үүсгэнэ. Эрх: зөвхөн та
   **Read & Write**, бусад бүх хүн **Deny**. Нөөцийн `platform-backup` хэрэглэгчид ч эрх өгөхгүй: сервер рүү халдсан
   хүн түлхүүрт хүрэх ёсгүй. Хавтас үүсгэхэд шифрлэх сонголт гарвал асааж, түүний нууц үгийг тусад нь хадгална.
2. Notebook дээр File Explorer-ийн хаягийн мөрөнд `\\192.168.1.10\keys` (NAS-ын өөрийн хаяг) гэж бичиж, өөрийн
   NAS-ын нэрээр нэвтэрнэ.
3. Хуулна:

   ```powershell
   Copy-Item "$env:USERPROFILE\productivity-keys\*" "\\192.168.1.10\keys\"
   ```

4. Хоёр хуулбар яг ижил эсэхийг шалгана. Файл бүрийн `Hash` хоёр газарт адилхан гарах ёстой:

   ```powershell
   Get-FileHash "$env:USERPROFILE\productivity-keys\*", "\\192.168.1.10\keys\*" | Format-Table Hash, Path
   ```

И-мэйл, чат, Google Drive, USB-ээр дамжуулахгүй. Файлын агуулгыг хэнд ч илгээхгүй. Notebook солих бол NAS-аас мөн
`productivity-keys` хавтсанд буцааж хуулна; `key.properties`-ийн `storeFile` мөр шинэ замыг заах ёстой.

**Апп угсрах:**

```powershell
cd mobile-flutter; flutter build apk --release --flavor production --dart-define=API_BASE_URL=https://buteemj.mpo.mn/api -PappLinksHost=buteemj.mpo.mn
```

Урьд нь debug түлхүүрээр суулгасан утсанд шинэ апп дээрээс нь суухгүй. Тэр утсан дээр эхлээд апп доторх илгээгээгүй
бичлэгийг илгээж дуусгаад (интернэттэй үед апп нээнэ), хуучныг устгаж, шинийг суулгана. Дараагийн шинэчлэлтүүд
хэвийн, дээрээс нь суана.

## 8. Гадны үйлчилгээ: Sentry, PostHog, Resend, Cloudflare

Дөрвүүлээ заавал биш. Тохиргоо нь хоосон бол унтраалттай, гадагш юу ч илгээхгүй. Бүртгэлийг байгууллагын и-мэйлээр
нээж, түлхүүрийг зөвхөн сервер дээрх `.env.production`-д бичээд `pp up -d backend` ажиллуулна. Апп, вэбийг дахин
угсрах шаардлагагүй: тэд зөвхөн өөрийн сервертэй харилцаж, Sentry, PostHog руу сервер дамжуулна.

**Sentry (алдаа хянах).** sentry.io дээр төсөл (платформ: Node.js) үүсгэнэ. **Project Settings → Client Keys (DSN)**-ийн
хаягийг `SENTRY_DSN`-д бичнэ. Сервер, вэб, утасны алдаа нэг төсөлд орж, `app` шошгоор (`server`, `web`, `phone`)
ялгарна. Алдааны төрөл, кодын байрлал, дэлгэц, хувилбар л очно; алдааны бичвэр, хүний нэр, IP очихгүй.
Дэлгэрэнгүйг `request_id` шошгоор серверийн логоос олно. Вэбийн код шахагдсан тул функцийн нэр богиноссон харагдана,
файлын нэр нь аль хуудас болохыг хэлнэ.

**PostHog (аль дэлгэц ашиглагдаж байгааг тоолох).** Төсөл нээхдээ **EU** бүсийг сонгоно. **Project Settings**-ийн
`phc_`-ээр эхэлсэн түлхүүрийг `POSTHOG_KEY`-д бичнэ (`phx_` хувийн түлхүүрийг бичихгүй). US бүс бол
`POSTHOG_HOST=https://us.i.posthog.com`. Хэн нээснийг илгээдэггүй тул хүний тоо биш, нээлтийн тоо харагдана.

Аль нэгийг асаахын өмнө ажилтнууддаа мэдэгдэнэ. Вэбийн `/privacy` хуудсанд юу илгээгдэхийг бичсэн.

**Resend (mpo.mn шуудангийн оронд).** resend.com → **Domains** дээр илгээх домэйноо нэмж, өгсөн DNS бичлэгүүдийг cPanel-ийн
Zone Editor-т оруулна. Одоогийн шуудангийн `MX`, `SPF` бичлэгийг бүү өөрчил; дэд домэйн (жишээ нь `send.mpo.mn`)
ашиглавал хамгийн аюулгүй. Дараа нь API түлхүүр (зөвхөн **Sending access**) үүсгэнэ:

```
MAIL_TRANSPORT=smtp
MAIL_FROM=Бүтээмжийн платформ <noreply@send.mpo.mn>
SMTP_HOST=smtp.resend.com
SMTP_PORT=465
SMTP_SECURE=
SMTP_USER=resend
SMTP_PASSWORD=<API түлхүүр>
```

Шалгах команд нь 0-р хэсгийн `mail-test`. Ингэвэл хүлээн авагчийн хаяг, захидлын агуулга Resend-ээр дамжина.

**Cloudflare (нийтийн IP-гүй сервер бол).** Сервер нийтийн IP-тэй бол энэ хэрэггүй: 0-р хэсгийн `A` бичлэг хангалттай.

Named tunnel ашиглахад домэйн нь Cloudflare дээр байх ёстой. `mpo.mn`-ийн DNS Cloudflare дээр биш (2026-12-28-нд
шалгав), тиймээс гурван сонголттой:

- **Тусдаа домэйн** авч Cloudflare-д нэмэх. `mpo.mn`-д огт хүрэхгүй тул хамгийн эрсдэлгүй.
- `mpo.mn`-ийг бүхэлд нь Cloudflare руу шилжүүлэх (nameserver солих). Байгууллагын вэб, шуудангийн бүх бичлэгийг
  алдалгүй зөөх ёстой, эс бөгөөс шуудан тасарна.
- Зөвхөн дэд домэйныг холбох (CNAME setup). Cloudflare-ийн Business-ээс дээш төлбөртэй багц шаардана.

Домэйн Cloudflare дээр байгаа бол:

1. Cloudflare → **Networking → Tunnels → Create a tunnel**. Гарч ирсэн суулгах командын урт түлхүүр нь (`eyJ…`) token.
   Түүнийг репогийн гадна нэг файлд хадгална.
2. Tunnel-ийн **Routes → Add route → Published application**: дэд домэйнээ сонгож, Service URL-д
   `http://localhost:<WEB_PORT>` (загварт 3001) гэж бичнэ. DNS бичлэгийг Cloudflare өөрөө үүсгэнэ.
3. `.env.production`-д `PUBLIC_URL=https://<хаяг>`, `TUNNEL_TOKEN_FILE=<файлын бүтэн зам>` бичиж, `COMPOSE_PROFILES`-оос
   `https`-ийг хасна.
4. Windows сервер дээр `scripts\start-public.ps1` ажиллуулна. Linux дээр Cloudflare-ийн өгсөн командаар
   `cloudflared`-ийг суулгаж, `DOMAIN`-д мөн хаягаа бичнэ.
