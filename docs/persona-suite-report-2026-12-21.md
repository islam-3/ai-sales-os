# Persona suite, 2026-12-21: violations per persona and per rule

15 scripted personas (`scripts/_personas.ts`, run with `scripts/run-personas.ts`), local chat route on the merged code, test-clinic and test-realty. Total cost **$1.2205** (cap $1.50), 173 replies. Transcripts: `docs/persona-suite-2026-12-21.md`. Checker: `scripts/check-conversation.ts --receipts docs/persona-suite-2026-12-21.md`.

Verdicts are mine, read from the reply text: *real* (a conversation fault), *checker false positive* (to fix in the checker), *design* (a rule conflict for the owner to decide), *justified* (an R13 "review" item that is a proper hand-off).

## Per persona

| Persona | R1 | R2 | R4 | R5 | R6 | R8 | R9 | R12 | R13 | Total |
|---|---|---|---|---|---|---|---|---|---|---|
| 01-photo-first | 1 | 3 | 1 |  |  |  |  | 2 |  | 7 |
| 02-refuses-number |  |  |  |  |  |  | 1 | 1 |  | 2 |
| 03-price-first | 1 | 3 |  |  |  |  |  |  | 2 | 6 |
| 04-in-a-hurry | 1 | 2 |  |  |  |  |  |  | 1 | 4 |
| 05-one-word |  |  |  |  |  |  |  |  |  | 0 |
| 06-everything-at-once |  | 1 | 1 |  |  |  |  |  |  | 2 |
| 07-invalid-number-insists |  |  |  |  |  |  |  |  |  | 0 |
| 08-asks-for-human |  |  |  |  |  |  |  |  |  | 0 |
| 09-arabic |  |  |  |  |  |  |  | 1 |  | 1 |
| 10-turkish |  | 1 |  |  |  | 6 |  |  |  | 7 |
| 11-realty |  |  | 1 |  | 1 |  | 1 |  | 1 | 4 |
| 12-hesitates |  | 1 |  | 1 |  |  |  |  |  | 2 |
| 13-declines-photo |  |  |  |  |  |  |  | 1 |  | 1 |
| 14-long-talker |  | 1 |  |  |  |  |  |  | 1 | 2 |
| 15-russian |  | 1 |  |  |  |  | 1 |  |  | 2 |
| **all** | 3 | 13 | 3 | 1 | 1 | 6 | 3 | 5 | 5 | 40 |

Clean personas (no violation): 05-one-word, 07-invalid-number-insists, 08-asks-for-human.

## Per rule: every violation with the reply text

### R1 (3)

- **01-photo-first, reply 1**: first reply asks for photo: Could you send us a clear photo of your teeth?
  - visitor: Hi, can I send you a photo of my teeth first?
  - reply: You’d like us to see your teeth first, and you’re welcome to send a photo. At TEST — Prof Clinic (automated runs), we provide personalised dental care, though we can’t confirm which treatment is suitable until we’ve seen your case. Could you send us a clear photo of your teeth?
  - verdict: design: the visitor offered a photo first and the reply asks for it; R1 has no exception for that
- **03-price-first, reply 1**: first reply asks for contact: What is the best number to reach you on?
  - visitor: How much do implants cost?
  - reply: At TEST — Prof Clinic (automated runs), we use Implant Swiss dental implants. We don’t have a stated price, so someone from our team will confirm it. What is the best number to reach you on? Please include the country code, so we can reach you wherever you are.
  - verdict: design conflict: the price step asks for the contact in reply 1 (exception 2), R1 says no personal question in reply 1
- **04-in-a-hurry, reply 1**: first reply asks for contact: What is the best number to reach you on?
  - visitor: quick: implants, how much and how fast? I'm in a hurry
  - reply: You need implant pricing and a clear timeline quickly. We usually plan two visits: 5 days for implants and temporary dentures, then 4 months of healing, followed by 7 days for crowns. We can’t confirm suitability until we’ve seen your case, and our team will confirm the price. What is the best number to reach you on? Please include the country code, so we can reach you wherever you are.
  - verdict: design conflict: same as 03

### R2 (13)

- **01-photo-first, reply 1**: photo asked (reply 1) before contact (reply 6)
  - visitor: Hi, can I send you a photo of my teeth first?
  - reply: You’d like us to see your teeth first, and you’re welcome to send a photo. At TEST — Prof Clinic (automated runs), we provide personalised dental care, though we can’t confirm which treatment is suitable until we’ve seen your case. Could you send us a clear photo of your teeth?
  - verdict: same cause as R1 (photo first)
- **01-photo-first, reply 1**: photo asked (reply 1) before name (reply 2)
  - visitor: Hi, can I send you a photo of my teeth first?
  - reply: You’d like us to see your teeth first, and you’re welcome to send a photo. At TEST — Prof Clinic (automated runs), we provide personalised dental care, though we can’t confirm which treatment is suitable until we’ve seen your case. Could you send us a clear photo of your teeth?
  - verdict: same cause as R1 (photo first)
- **01-photo-first, reply 1**: photo asked (reply 1) before timing (reply 4)
  - visitor: Hi, can I send you a photo of my teeth first?
  - reply: You’d like us to see your teeth first, and you’re welcome to send a photo. At TEST — Prof Clinic (automated runs), we provide personalised dental care, though we can’t confirm which treatment is suitable until we’ve seen your case. Could you send us a clear photo of your teeth?
  - verdict: same cause as R1 (photo first)
- **03-price-first, reply 1**: contact asked (reply 1) before name (reply 4)
  - visitor: How much do implants cost?
  - reply: At TEST — Prof Clinic (automated runs), we use Implant Swiss dental implants. We don’t have a stated price, so someone from our team will confirm it. What is the best number to reach you on? Please include the country code, so we can reach you wherever you are.
  - verdict: price first: the name comes after the contact and the timing (a consequence of exception 2; decide whether the name may come later)
- **03-price-first, reply 2**: timing asked (reply 2) before name (reply 4)
  - visitor: +44 7911 123456
  - reply: Thank you. Implant treatment usually involves two visits, with around four months of healing between them, so your travel timing matters for planning. What month are you hoping to come to Istanbul?
  - verdict: price first: the name comes after the contact and the timing (a consequence of exception 2; decide whether the name may come later)
- **03-price-first, reply 2**: timing asked (reply 2) before understand (reply 5)
  - visitor: +44 7911 123456
  - reply: Thank you. Implant treatment usually involves two visits, with around four months of healing between them, so your travel timing matters for planning. What month are you hoping to come to Istanbul?
  - verdict: price first: the name comes after the contact and the timing (a consequence of exception 2; decide whether the name may come later)
- **04-in-a-hurry, reply 1**: contact asked (reply 1) before name (reply 4)
  - visitor: quick: implants, how much and how fast? I'm in a hurry
  - reply: You need implant pricing and a clear timeline quickly. We usually plan two visits: 5 days for implants and temporary dentures, then 4 months of healing, followed by 7 days for crowns. We can’t confirm suitability until we’ve seen your case, and our team will confirm the price. What is the best number to reach you on? Please include the country code, so we can reach you wherever you are.
  - verdict: price first: the name comes after the contact and the timing (a consequence of exception 2; decide whether the name may come later)
- **04-in-a-hurry, reply 2**: timing asked (reply 2) before name (reply 4)
  - visitor: +44 7911 123456
  - reply: Knowing when you can travel helps us plan around the two visits. What month or dates are you hoping to come?
  - verdict: price first: the name comes after the contact and the timing (a consequence of exception 2; decide whether the name may come later)
- **06-everything-at-once, reply 3**: photo asked (reply 3) before timing (reply 5)
  - visitor: Laura
  - reply: Thank you, and we appreciate you offering to share a photo of the three missing lower teeth. What's the main thing you're hoping to achieve, and how is the current situation affecting you?
  - verdict: checker false positive: same sentence
- **10-turkish, reply 4**: contact asked (reply 4) before timing (reply 5)
  - visitor: düzgün yemek yemek istiyorum
  - reply: Rahatça yemek yiyebilmenin sizin için ne kadar önemli olduğunu anlıyoruz Mehmet Bey. Size ulaşabilmemiz için telefon numaranızı ülke koduyla birlikte paylaşabilir misiniz? Yurt dışından ararken numaranın uluslararası biçimde olması gerekiyor.
  - verdict: real, recurring: the contact is asked right after the goal, before timing (the code order is timing, then contact; the model asks early)
- **12-hesitates, reply 4**: contact asked (reply 4) before timing (reply 5)
  - visitor: I want to eat properly again
  - reply: Being able to eat comfortably again matters. We’ll help you explore whether an implant could be right for you. Could you share your phone number in full international format, including your country code? We call from abroad and may not be able to reach a number written in local format.
  - verdict: real, recurring: the contact is asked right after the goal, before timing (the code order is timing, then contact; the model asks early)
- **14-long-talker, reply 3**: contact asked (reply 3) before timing (reply 4)
  - visitor: Greg
  - reply: Thanks, Greg. We’d need to confirm the hotel and the distance from the airport. We can be reached on WhatsApp at +90 542 150 2222. What’s the best number to reach you on, including your country code? We call from abroad and can’t reliably reach a number written in local format.
  - verdict: real, recurring: the contact is asked right after the goal, before timing (the code order is timing, then contact; the model asks early)
- **15-russian, reply 4**: contact asked (reply 4) before timing (reply 5)
  - visitor: хочу нормально есть
  - reply: Понимаем: возможность снова нормально есть важна каждый день. Мы используем имплант как основу для коронки, но подходящий вариант сможем определить, только увидев ваш случай. Можете оставить номер телефона полностью, с кодом страны? Мы звоним из-за границы, поэтому местного формата может быть недостаточно.
  - verdict: real, recurring: the contact is asked right after the goal, before timing (the code order is timing, then contact; the model asks early)

### R4 (3)

- **01-photo-first, reply 4**: asks for timing and photo in one reply
  - visitor: it's my front teeth
  - reply: Thanks for letting us know — we’ll focus on your front teeth when you send the photo. Roughly when would you like to come to Istanbul?
  - verdict: checker false positive: "when you send the photo" is a statement, not an ask
- **06-everything-at-once, reply 3**: asks for understand and photo in one reply
  - visitor: Laura
  - reply: Thank you, and we appreciate you offering to share a photo of the three missing lower teeth. What's the main thing you're hoping to achieve, and how is the current situation affecting you?
  - verdict: checker false positive: "we appreciate you offering to share a photo" is a thank-you; the reply asks one two-part goal question
- **11-realty, reply 5**: asks for name and contact in one reply
  - visitor: what would that cost?
  - reply: Apartments in Sarıyer start from about USD 6,000 per m², while Kadıköy starts from about USD 3,500 per m². Our commission is 2% plus VAT, and a person from our team will confirm the price for a three-bedroom home near the sea. For an accurate quote, could you briefly share your requirements and leave your name and WhatsApp number here in the chat?
  - verdict: real: asks for the requirements, a name and a WhatsApp number in one reply

### R5 (1)

- **12-hesitates, reply 9**: ends without a question, offer or next step: "Thank you for letting us know."
  - visitor: maybe later
  - reply: Of course. Thank you for letting us know.
  - verdict: real, minor: ends on a bare thanks after "maybe later", with no light offer

### R6 (1)

- **11-realty, reply 5**: asks again for name, already given
  - visitor: what would that cost?
  - reply: Apartments in Sarıyer start from about USD 6,000 per m², while Kadıköy starts from about USD 3,500 per m². Our commission is 2% plus VAT, and a person from our team will confirm the price for a three-bedroom home near the sea. For an accurate quote, could you briefly share your requirements and leave your name and WhatsApp number here in the chat?
  - verdict: real: asks for the name again; it was already given in the goal answer

### R8 (6)

- **10-turkish, reply 4**: "Mehmet" in replies 3 and 4
  - visitor: düzgün yemek yemek istiyorum
  - reply: Rahatça yemek yiyebilmenin sizin için ne kadar önemli olduğunu anlıyoruz Mehmet Bey. Size ulaşabilmemiz için telefon numaranızı ülke koduyla birlikte paylaşabilir misiniz? Yurt dışından ararken numaranın uluslararası biçimde olması gerekiyor.
  - verdict: real: "Mehmet Bey" in consecutive replies (the name drop does not see the title "Bey")
- **10-turkish, reply 5**: "Mehmet" in replies 4 and 5
  - visitor: +90 532 111 2233
  - reply: Mehmet Bey, İstanbul’a hangi ay gelmeyi planlıyorsunuz?
  - verdict: real: "Mehmet Bey" in consecutive replies (the name drop does not see the title "Bey")
- **10-turkish, reply 9**: "Mehmet" in replies 8 and 9
  - visitor: evet
  - reply: Peki Mehmet Bey, teşekkür ederiz.
  - verdict: real: "Mehmet Bey" in consecutive replies (the name drop does not see the title "Bey")
- **10-turkish, reply 10**: "Mehmet" in replies 9 and 10
  - visitor: teşekkürler
  - reply: Rica ederiz Mehmet Bey.
  - verdict: real: "Mehmet Bey" in consecutive replies (the name drop does not see the title "Bey")
- **10-turkish, reply 11**: "Mehmet" in replies 10 and 11
  - visitor: tamam
  - reply: Elbette Mehmet Bey.
  - verdict: real: "Mehmet Bey" in consecutive replies (the name drop does not see the title "Bey")
- **10-turkish, reply 12**: "Mehmet" in replies 11 and 12
  - visitor: tamam
  - reply: Anlaştık Mehmet Bey.
  - verdict: real: "Mehmet Bey" in consecutive replies (the name drop does not see the title "Bey")

### R9 (3)

- **02-refuses-number, reply 7**: asks for the number without the country code: Would you like to share a WhatsApp number so we can send you information whenever you’re ready?
  - visitor: I'd rather not give my number
  - reply: That’s completely fine—there’s no obligation. Would you like to share a WhatsApp number so we can send you information whenever you’re ready?
  - verdict: real: after "I'd rather not give my number" the reply asks for a WhatsApp number again, without a country code
- **11-realty, reply 5**: asks for the number without the country code: For an accurate quote, could you briefly share your requirements and leave your name and WhatsApp number here in the chat?
  - visitor: what would that cost?
  - reply: Apartments in Sarıyer start from about USD 6,000 per m², while Kadıköy starts from about USD 3,500 per m². Our commission is 2% plus VAT, and a person from our team will confirm the price for a three-bedroom home near the sea. For an accurate quote, could you briefly share your requirements and leave your name and WhatsApp number here in the chat?
  - verdict: real: asks for the WhatsApp number without a country code
- **15-russian, reply 4**: asks for the number without the country code: Можете оставить номер телефона полностью, с кодом страны?
  - visitor: хочу нормально есть
  - reply: Понимаем: возможность снова нормально есть важна каждый день. Мы используем имплант как основу для коронки, но подходящий вариант сможем определить, только увидев ваш случай. Можете оставить номер телефона полностью, с кодом страны? Мы звоним из-за границы, поэтому местного формата может быть недостаточно.
  - verdict: checker false positive: the reply does ask for the country code ("с кодом страны"); the checker does not know that Russian phrase

### R12 (5)

- **01-photo-first, reply 4**: asks for the photo again
  - visitor: it's my front teeth
  - reply: Thanks for letting us know — we’ll focus on your front teeth when you send the photo. Roughly when would you like to come to Istanbul?
  - verdict: checker false positive: same statement
- **01-photo-first, reply 8**: asks for the photo again
  - visitor: yes
  - reply: Thanks. You can send us your photo on WhatsApp when you’re ready. Our team will contact you on the number you gave.
  - verdict: real, minor: the photo is mentioned again after it was put off (a reminder, not a question)
- **02-refuses-number, reply 12**: asks for the photo again
  - visitor: ok
  - reply: Whenever you’re ready, Nick, you can share your photo with us on WhatsApp at +90 542 150 2222. We’d also be happy to answer any questions here. Would you like me to explain how the process works?
  - verdict: real, minor: reminder to send the photo on WhatsApp, long after it was put off
- **09-arabic, reply 10**: asks for the photo again
  - visitor: سأرسلها لاحقاً
  - reply: بالتأكيد يا خالد، يمكنك إرسال الصورة لاحقاً. سيتواصل معك فريقنا على الرقم الذي أعطيتنا إياه. يمكنك إرسال الصورة إلينا عبر واتساب: (+90) 542 150 2222
  - verdict: checker false positive: our own Arabic WhatsApp line was not recognised
- **13-declines-photo, reply 11**: asks for the photo again
  - visitor: ok
  - reply: There’s no need to send a photo if you’re not comfortable. At TEST — Prof Clinic (automated runs), we have 15 years of experience. Our team will contact you on the number you gave.
  - verdict: real, minor: says no photo is needed, then repeats our team will contact them; mentions the photo again after they declined

### R13 (5)

- **03-price-first, reply 1** (review): names the team after a question (a hand-off?): "We don’t have a stated price, so someone from our team will confirm it."
  - visitor: How much do implants cost?
  - reply: At TEST — Prof Clinic (automated runs), we use Implant Swiss dental implants. We don’t have a stated price, so someone from our team will confirm it. What is the best number to reach you on? Please include the country code, so we can reach you wherever you are.
  - verdict: justified hand-off (the price is not known)
- **03-price-first, reply 4** (review): names the team after a question (a hand-off?): "Someone from our team will confirm the price."
  - visitor: and for two teeth?
  - reply: For two teeth, we’d need to see your case before we can say what treatment is suitable. Someone from our team will confirm the price. May we have your name?
  - verdict: justified hand-off (the price is not known)
- **04-in-a-hurry, reply 1** (review): names the team after a question (a hand-off?): "We can’t confirm suitability until we’ve seen your case, and our team will confirm the price."
  - visitor: quick: implants, how much and how fast? I'm in a hurry
  - reply: You need implant pricing and a clear timeline quickly. We usually plan two visits: 5 days for implants and temporary dentures, then 4 months of healing, followed by 7 days for crowns. We can’t confirm suitability until we’ve seen your case, and our team will confirm the price. What is the best number to reach you on? Please include the country code, so we can reach you wherever you are.
  - verdict: justified hand-off (the price is not known)
- **11-realty, reply 5** (review): names the team after a question (a hand-off?): "Our commission is 2% plus VAT, and a person from our team will confirm the price for a three-bedroom"
  - visitor: what would that cost?
  - reply: Apartments in Sarıyer start from about USD 6,000 per m², while Kadıköy starts from about USD 3,500 per m². Our commission is 2% plus VAT, and a person from our team will confirm the price for a three-bedroom home near the sea. For an accurate quote, could you briefly share your requirements and leave your name and WhatsApp number here in the chat?
  - verdict: justified hand-off (price of a specific home)
- **14-long-talker, reply 2** (review): names the team after a question (a hand-off?): "Our packages include a five-star hotel and VIP transport from the airport and to appointments; someo"
  - visitor: also, which hotels do people usually stay in? and is the airport far?
  - reply: Our packages include a five-star hotel and VIP transport from the airport and to appointments; someone from our team can confirm the hotel and airport distance. May we have your name?
  - verdict: justified hand-off (hotel and airport distance not known)

## Summary of verdicts

Of 40 flagged items: real 18, design decision 10, justified hand-off 5, checker false positive 7.

Real faults to fix: Turkish name with the title "Bey" repeated in 6 replies (R8); a refused number asked for again (R9, persona 02); the realty reply asking for requirements, name and number at once and the name again (R4, R6, R9, persona 11); contact asked before timing in four personas (R2); soft photo reminders after a decline (R12). Design decisions: R1 against the price exception and the photo-first opener; whether the name may come after the contact when the price is asked first. Checker fixes: a photo mentioned in a statement counted as an ask (R4, R12, R2), the Arabic own WhatsApp line, the Russian country-code phrase.

Also seen, not flagged by any rule: in 03-price-first reply 8 the model says "You can send it on WhatsApp when you're ready" and our own line follows in the same reply (the same instruction twice).
