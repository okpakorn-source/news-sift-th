# News Sift TH

[English](README.md) · [ตัวอย่างข้อมูลสมมติ](examples/demo.json) · [สัญญาอนุญาต MIT](LICENSE)

โมดูลค้นข่าวภาษาไทยและอังกฤษด้วย [Exa Search](https://exa.ai/docs/reference/search), RSS, Serper และ Tavily
สำหรับ Node.js 22 ขึ้นไป ใช้ผ่านบรรทัดคำสั่งหรือเรียกจากเซิร์ฟเวอร์ได้โดยตรง
ผลลัพธ์มีลิงก์ต้นฉบับ เวลาเผยแพร่ และข้อความบางส่วนสำหรับเทียบข่าวก่อนเขียน

## ทดลองฟรีในเครื่อง

```sh
git clone https://github.com/okpakorn-source/news-sift-th.git
cd news-sift-th
npm run demo
npm test
```

ตัวอย่างใช้ข้อมูลสมมติ 6 รายการ ไม่ต่ออินเทอร์เน็ตและไม่ต้องมีคีย์
ระบบตัดรายการที่เก่าเกิน 24 ชั่วโมง ลบ URL ซ้ำที่ต่างกันแค่รหัสติดตาม
รวมพาดหัวที่เขียนว่า “3 สาย” และ “๓ สาย” เหลือ 3 กลุ่มข่าว โดยยังเปิดดูลิงก์ของทั้งสองสำนักได้

## ค้นข่าวจริงโดยไม่ต้องใช้คีย์

รุ่น 0.2 นำตัวอ่าน RSS การแปลงผลจาก Serper และ Tavily และวิธีรวมผลจากหลายแหล่งในระบบข่าวเดิม
มาใช้แยกกันได้โดยไม่ต้องต่อฐานข้อมูล

```sh
node bin/news-sift.js "ไทย" --source rss --markdown
node bin/news-sift.js "president" --language en --source rss
npm run check:feeds
```

โหมด RSS ค้นคำในพาดหัวและคำอธิบายภายในเครื่อง ฟีดภาษาไทยมาจากข่าวสด มติชน และ Workpoint Today
ส่วนภาษาอังกฤษมาจาก BBC World โปรแกรมเก็บฟีดไว้ในหน่วยความจำ 15 นาทีในโปรเซสเดียวกัน
ค้นได้เฉพาะรายการที่ยังอยู่ในฟีด คำสั่งสุดท้ายแสดงจำนวนผล เวลาที่ใช้ และจำนวนฟีดที่ขัดข้อง

## เทียบผลจากหลายแหล่ง

```sh
node --env-file=.env bin/news-sift.js "รถไฟ" --source rss --source exa --hours 12
```

เลือกเพิ่ม `--source serper` หรือ `--source tavily` ได้ด้วย เก็บคีย์ไว้ฝั่งเซิร์ฟเวอร์ใน
`SERPER_API_KEY` และ `TAVILY_API_KEY` ตามลำดับ แต่ละบริการที่เลือกอาจคิดค่าค้นแยกกัน
โปรแกรมตรวจว่ามีคีย์ครบก่อน แล้วจึงค้นพร้อมกันโดยส่งคีย์แยกให้แต่ละบริการ

```js
import { collectNews } from '@okpakorn-source/news-sift-th';

const digest = await collectNews('รถไฟ', { sources: ['rss', 'exa'], hours: 12 });
console.table(digest.sources);
for (const story of digest.stories) console.log(story.source, story.via, story.url);
```

ถ้าบางบริการล่ม ผลจากบริการอื่นยังอยู่ ดูสถานะได้ที่ `digest.sources`
และดูว่าบริการใดพบ URL เดียวกันได้ที่ `story.via` ถ้าทุกบริการล่ม โปรแกรมจะแจ้งข้อผิดพลาด
เมื่อไม่ระบุแหล่งค้น `collectNews()` จะใช้ RSS ส่วน CLI และ `searchNews()` จะใช้ Exa

## ค้นผ่าน Exa

เก็บ `EXA_API_KEY` จาก [แดชบอร์ด Exa](https://dashboard.exa.ai/) ในตัวแปรสภาพแวดล้อมฝั่งเซิร์ฟเวอร์
หรือใส่ในไฟล์ `.env` ที่เครื่องตัวเอง บรรทัดละหนึ่งค่า เช่น `EXA_API_KEY=ใส่คีย์ของคุณที่นี่`
ห้ามใส่คีย์ในโค้ดหน้าเว็บหรืออัปโหลดไฟล์นี้ขึ้น GitHub

```sh
node --env-file=.env bin/news-sift.js "ฝนตกหนักภาคใต้" --hours 12 --markdown
node --env-file=.env bin/news-sift.js "มาตรการลดฝุ่น" --domain thaipbs.or.th --domain prd.go.th
node --env-file=.env bin/news-sift.js "Bangkok public transport" --language en --limit 5
```

แต่ละคำสั่งเรียก Exa หนึ่งครั้งและอาจมีค่าใช้จ่าย ระบบใช้โหมด `lite` และไม่ลองซ้ำอัตโนมัติ
ค่าเริ่มต้นค้นย้อนหลัง 24 ชั่วโมง ขอผลลัพธ์ 10 รายการก่อนคัดกรอง และรอไม่เกิน 4 วินาที
ถ้าหมดเวลารอ ฝั่ง Exa อาจยังนับการใช้งานได้ ข่าวที่เพิ่งเผยแพร่อาจยังไม่อยู่ในดัชนีค้นหา

## ใช้กับระบบข่าว

ติดตั้งในโปรเจกต์ Node.js หรือ Next.js ที่ต้องการเรียกใช้งาน

```sh
npm install github:okpakorn-source/news-sift-th#v0.2.0
```

```js
import { searchNews, toMarkdown } from '@okpakorn-source/news-sift-th';

const digest = await searchNews('พยากรณ์อากาศ', {
  language: 'th', hours: 12, limit: 8, timeoutMs: 4000
});
console.log(toMarkdown(digest));
```

- `digest.stories` เป็นรายการข่าวสำหรับส่งต่อในระบบ ส่วน `toMarkdown` จัดข้อความให้อ่านง่ายตามเวลาไทย
- `story.url` ชี้ไปที่ต้นฉบับ ส่วน `story.alsoReportedBy` เก็บแหล่งข่าวอื่นที่มีพาดหัวตรงกัน
- โปรแกรมสลับแสดงสำนักข่าวตามชื่อโฮสต์ ผลลัพธ์อาจมีหลายภาษา เพราะภาษาที่เลือกเป็นคำแนะนำในการค้น
- ถ้าข่าวไม่มีวันเผยแพร่หรืออยู่นอกช่วงเวลาที่เลือก ระบบจะตัดออก ผลลัพธ์จึงอาจน้อยกว่าจำนวนที่ขอ
- พาดหัวตรงกันอาจมาจากข่าวต้นทางเดียวกัน ควรตรวจข้อเท็จจริงและสิทธิ์ใช้เนื้อหาจากแหล่งต้นฉบับ
- บริการ API ที่เลือกจะได้รับคำค้นและตัวกรองที่รองรับ หลีกเลี่ยงการใส่ข้อมูลส่วนตัวหรือข้อมูลข่าวที่ยังเปิดเผยไม่ได้

ดู[ตัวเลือกทั้งหมดและตัวอย่างประมวลผลแบบออฟไลน์](README.md#use-it-from-a-server)
หากพบพาดหัวภาษาไทยที่จับกลุ่มผิด ส่งตัวอย่างข้อมูลสมมติพร้อมผลลัพธ์ที่คาดหวังได้ใน GitHub Issues
