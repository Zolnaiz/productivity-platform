# Google Play listing - Бүтээмж

What to paste into the Play Console, worked out from what the app does.
Check it against the app once more before submitting; Play holds the
developer responsible for every answer.

## App details

| Field | Value |
|---|---|
| App name (30 characters at most) | Бүтээмж: 5S ба ажлын туслах |
| Package | mn.bilzeno.productivity |
| Category | Business |
| Contact email | CONTACT_EMAIL |
| Website | https://bilzeno.github.io |
| Privacy policy | https://bilzeno.github.io/productivity/privacy.html |
| Account deletion | https://bilzeno.github.io/productivity/delete-account.html |
| Store icon | `store/icon-512.png` |

## Short description (80 characters at most)

**Монгол:** Ажил, 5S аудит, санаа, тайланг нэг дор. Сүлжээгүй үед ч ажиллана.

**English:** Tasks, 5S audits, ideas and reports in one place. Works offline too.

## Full description

### Монгол

Бүтээмж бол байгууллагын өдөр тутмын ажил, 5S аудит, сайжруулалтын санааг нэг дор нэгтгэсэн ажлын туслах юм. Та үүнийг байгууллагынхаа урилгаар ашиглана.

• Миний ажил - хоцорсон, өнөөдөр, энэ долоо хоногт дуусах ажил дарааллаараа. Ажлыг нэг товшилтоор дуусгана.
• Өдрийн бүртгэл ба долоо хоногийн тайлан - юу хийсэн, дараа нь юу хийх, юу саад болж байгааг хоёр минутад.
• 5S аудит - талбайн QR шошгыг уншуулж шалгах хуудсыг бөглөнө. Зөв байдлын зураг харагдаж, дутуу зүйл автоматаар ажил болно.
• Улаан шошго ба зураг - талбай дээр харсан асуудлаа зурагтай бүртгэнэ.
• Санааны хайрцаг - сайжруулалтын санаагаа зурагтай илгээж, юу болсныг нь харна.
• Gemba явалт - удирдлага цехэд харсан, сонссон зүйлээ бүртгэж, дараагийн алхмыг шууд ажил болгоно.
• Сүлжээгүй үед ч ажиллана - хийсэн зүйл утсанд хадгалагдаж, сүлжээ ормогц илгээгдэнэ.
• Монгол, англи хэлээр. Том үсэг, бараан горимд тохирно.

Апп зар сурталчилгаа, хэрэглэгч мөрдөх аналитик агуулдаггүй.

### English

Бүтээмж is a workplace assistant that brings an organization's daily work, 5S audits and improvement ideas together. You use it on your organization's invitation.

• My work - late, due today and this week, in that order. Finish a task with one tap.
• Daily write-up and weekly check-in - what got done, what is next, what is in the way, in two minutes.
• 5S audits - scan an area's QR label and walk its checklist. The photo of how it should look is there, and every shortfall becomes a task.
• Red tags and photos - record what you found in the area, with a picture.
• Idea box - send an improvement idea with a photo and see what became of it.
• Gemba walks - managers record what they saw and heard on the floor; each next step becomes a task at once.
• Works offline - what you do is kept on the phone and sent when the network is back.
• In Mongolian and English. Works with large text and dark mode.

No advertising and no tracking analytics.

## Data safety answers

**If the server has `SENTRY_DSN` or `POSTHOG_KEY` set** (off by default), also declare *App info and performance: crash logs* and *App activity: app interactions*, purpose analytics, not linked to a person, and publish the matching "Error and usage reports" section of the web's /privacy at the policy address above.

| Question | Answer |
|---|---|
| Does the app collect or share user data? | Yes, collects. Not shared (see AI note below). |
| Is all data encrypted in transit? | Yes (HTTPS) |
| Can users request deletion? | Yes - in the app (Account → Request account deletion) and at the deletion URL |

Data collected, all **required for app functionality**, none for advertising or analytics:

| Data type | Collected | Why |
|---|---|---|
| Personal info → Name | Yes | Account, and who did what |
| Personal info → Email address | Yes | Sign-in, notifications |
| Personal info → Phone number | Optional | Only if the organization enters it |
| Personal info → Other (position, department) | Yes | Work assignment and reports |
| Photos and videos → Photos | Yes, user-initiated | Red tags, audit shortfalls, idea photos |
| App activity → Other user-generated content | Yes | Tasks, work logs, audits, ideas, check-ins, gemba notes |
| Device or other IDs | Yes | A random token the app creates, to keep sign-in sessions apart - not a hardware ID |

**AI note:** if an organization turns on the monthly summary draft, the month's aggregate figures and anonymous obstacles - no names - are sent to Anthropic to write the draft. Under Play's definitions a service provider processing data on the developer's behalf is not "sharing"; declare it as such only if Play's current wording says otherwise.

## Content rating

Questionnaire category: **Utility, productivity, communication or other**. No violence, sexual content, gambling, or user-to-user public content. Expected rating: Everyone / 3+.

## Target audience

18 and over (a workplace tool). Not designed for children.

## App access (for Google's reviewers)

The app needs an account. Give the reviewers a test account on the production server:

- Email: a reviewer account created for them (not a real person's)
- Password: set it in the Play Console only
- Steps: "Sign in with the email and password above. The Tasks, 5S and Ideas tabs show demonstration data."

## Screenshots to take (phone, portrait, at least 2, up to 8)

1. Tasks - grouped by late / today / this week
2. 5S - the list of areas with scores
3. An audit checklist with the standard photo at the top
4. Idea box - an idea with its reply
5. Offline banner - "kept on this phone"
6. The morning huddle on the web, as a feature graphic (1024 x 500)
