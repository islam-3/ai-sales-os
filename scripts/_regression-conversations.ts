// Real conversations from manual tests on prof-clinic, kept as regression cases.
// Numbers are replaced by fake ones; everything else is as it was written. Not a test.
//   saleh: 2026-12-28, timing asked three times after "No", "No", "Still in dont know"
//   hmido: 2026-12-26, a month asked again after "Didn't decide yet"
//   sam:   2026-12-27, dates asked again after "ASAP"; "A photo is fine." after a photo ask
export type RegressionTurn = { role: "user" | "assistant"; content: string };
export const REGRESSION: Record<"saleh" | "hmido" | "sam", RegressionTurn[]> = {
  "saleh": [
    {
      "role": "assistant",
      "content": "Welcome to Prof Clinic in Istanbul. We specialize in dental care, hair transplant, aesthetics, and bariatric treatment, bringing 15 years of specialized expertise to patients from around the world. How can we help you today?"
    },
    {
      "role": "user",
      "content": "Dental treatment"
    },
    {
      "role": "assistant",
      "content": "We offer dental treatments ranging from teeth whitening to implants and smile makeovers. What would you like to change about your smile?"
    },
    {
      "role": "user",
      "content": "Restore missing teeth"
    },
    {
      "role": "assistant",
      "content": "We can restore missing teeth with dental implants. Treatment usually involves two visits: five days for implants and temporary dentures, followed by a four-month healing period, then seven days for crowns.\n\nHow many teeth are you missing?"
    },
    {
      "role": "user",
      "content": "A lot"
    },
    {
      "role": "assistant",
      "content": "We understand—having many missing teeth can make everyday things feel difficult. What’s your name?"
    },
    {
      "role": "user",
      "content": "Saleh"
    },
    {
      "role": "assistant",
      "content": "Thank you, Saleh. We’re glad you reached out.\n\nHow are your missing teeth affecting you day to day?"
    },
    {
      "role": "user",
      "content": "I can’t eat or even smile"
    },
    {
      "role": "assistant",
      "content": "We’re sorry you’re dealing with that. Not being able to eat comfortably or smile can take a real toll.\n\nWhat’s the best number to reach you on, including your country code? We call from abroad, so we need the full international number."
    },
    {
      "role": "user",
      "content": "+442071838750"
    },
    {
      "role": "assistant",
      "content": "Thank you. When are you planning to come to Istanbul—do you have dates or a month in mind?"
    },
    {
      "role": "user",
      "content": "No"
    },
    {
      "role": "assistant",
      "content": "No problem, Saleh. Do you have a rough month in mind for your first visit to Istanbul?"
    },
    {
      "role": "user",
      "content": "No"
    },
    {
      "role": "assistant",
      "content": "We understand you don’t have dates or a month in mind yet. Roughly when would you like to come?"
    },
    {
      "role": "user",
      "content": "Still in dont know"
    },
    {
      "role": "assistant",
      "content": "That’s completely fine. There’s no rush, and we will be here when you’re ready.\n\nTo give you an accurate answer, could you share photos of your teeth, or a recent dental X-ray if you have one here, if you can?"
    },
    {
      "role": "user",
      "content": "[Photo attached: tenant/session/photo.jpg]"
    },
    {
      "role": "assistant",
      "content": "Thank you for sharing the photo, Saleh. At Prof Clinic, we use Implant Swiss dental implants and provide a lifetime warranty on them. We can’t promise which treatment is suitable from a photo alone, but we can explain how implants may support replacement teeth.\n\nWould you like to know more about that?"
    },
    {
      "role": "user",
      "content": "Yes"
    },
    {
      "role": "assistant",
      "content": "An implant is a small titanium post placed in the jawbone to act as an artificial tooth root. It can support a crown, bridge or denture. We can’t promise which option is suitable until we’ve seen your case. Our team will contact you on the number you gave to discuss the next steps."
    },
    {
      "role": "user",
      "content": "Ok thank you"
    },
    {
      "role": "assistant",
      "content": "You’re very welcome. We’re glad we could help."
    }
  ],
  "hmido": [
    {
      "role": "assistant",
      "content": "Hi! We're TEST — Prof Clinic (automated runs) in Istanbul. How can we help you today?"
    },
    {
      "role": "user",
      "content": "Dental treatment"
    },
    {
      "role": "assistant",
      "content": "We offer dental treatments ranging from whitening and smile makeovers to implants. What would you like to improve about your smile?"
    },
    {
      "role": "user",
      "content": "Restore missing teeth"
    },
    {
      "role": "assistant",
      "content": "We can explore options for replacing your missing teeth. How many teeth are you missing?"
    },
    {
      "role": "user",
      "content": "5"
    },
    {
      "role": "assistant",
      "content": "We understand you’re missing five teeth, and we’ll take that into account.\n\nMay we have your name?"
    },
    {
      "role": "user",
      "content": "Hmido"
    },
    {
      "role": "assistant",
      "content": "Nice to meet you, Hmido. We’d like to understand how this has been for you.\n\nWhat's the main thing you're hoping to achieve, and how is the current situation affecting you?"
    },
    {
      "role": "user",
      "content": "I hate my smile"
    },
    {
      "role": "assistant",
      "content": "We’re sorry you’re feeling that way. You can take this at your own pace; we can explain how dental implants work whenever you’re ready.\n\nWould you like me to explain how the process works?"
    },
    {
      "role": "user",
      "content": "Yes"
    },
    {
      "role": "assistant",
      "content": "For implants, we usually plan two visits: five days for implant placement and temporary dentures, followed by about four months of healing, then seven days for the crowns. We’d need to see your case before confirming whether implants are suitable. Roughly when would you like to come?"
    },
    {
      "role": "user",
      "content": "Didn’t decide yet"
    },
    {
      "role": "assistant",
      "content": "That’s completely fine, Hmido—there’s no need to decide now. If you’d like us to stay in touch without any obligation, could you share your WhatsApp number in full international format, including the country code? We call from abroad and can’t reach a locally written number."
    },
    {
      "role": "user",
      "content": "+447911123456"
    },
    {
      "role": "assistant",
      "content": "Thank you.\n\nCould you please double-check the number, including the country code?"
    },
    {
      "role": "user",
      "content": "Im sure"
    },
    {
      "role": "assistant",
      "content": "Thanks for confirming. At TEST — Prof Clinic (automated runs), we provide a lifetime warranty on implants and a 20-year warranty on crowns.\n\nCould you share photos of your teeth, or a recent dental X-ray if you have one? A photo is fine and helps us see your case."
    },
    {
      "role": "user",
      "content": "[Photo attached: tenant/session/photo.jpg]"
    },
    {
      "role": "assistant",
      "content": "Thank you for sharing the photo, Hmido. Even an approximate month would help us plan around the two visits. Is there a month you might be able to travel?"
    },
    {
      "role": "user",
      "content": "After i know the price"
    },
    {
      "role": "assistant",
      "content": "That makes sense—you’d like to know the price before making any plans. We don’t have a price to give you here, and we understand there’s no rush. We’ll be here when you’re ready.\n\nIs there anything you'd like to know more about?"
    },
    {
      "role": "user",
      "content": "How can i know the price?"
    },
    {
      "role": "assistant",
      "content": "We have your photo and the details you’ve shared. Our team will follow up with an accurate quote on the WhatsApp number you gave us.\n\nOur packages include a five-star hotel and VIP transport from the airport and to appointments."
    },
    {
      "role": "user",
      "content": "Ok"
    },
    {
      "role": "assistant",
      "content": "You’re welcome, Hmido. There’s no rush to decide."
    }
  ],
  "sam": [
    {
      "role": "assistant",
      "content": "Welcome to Prof Clinic in Istanbul. We specialize in dental care, hair transplant, aesthetics, and bariatric treatment, bringing 15 years of specialized expertise to patients from around the world. How can we help you today?"
    },
    {
      "role": "user",
      "content": "Dental treatment"
    },
    {
      "role": "assistant",
      "content": "We offer dental treatments including implants and smile makeovers. A Hollywood smile without implants usually takes one visit of seven days.\n\nWhat would you like to change about your teeth or smile?"
    },
    {
      "role": "user",
      "content": "Implants"
    },
    {
      "role": "assistant",
      "content": "For implants, we usually plan two visits: five days for implant placement and temporary dentures, followed by a four-month healing period and a seven-day visit for the crowns.\n\nWhat’s your name?"
    },
    {
      "role": "user",
      "content": "Sam"
    },
    {
      "role": "assistant",
      "content": "Nice to meet you, Sam.\n\nWhat's the main thing you're hoping to achieve, and how is the current situation affecting you?"
    },
    {
      "role": "user",
      "content": "I don’t have anyyy tethh"
    },
    {
      "role": "assistant",
      "content": "That’s a lot to live with. At Prof Clinic, we can discuss implant-supported dentures, but we can’t promise they’ll be suitable until we’ve seen your case. I can explain how implant-supported dentures work if you’d like.\n\nWould you like me to explain how the process works?"
    },
    {
      "role": "user",
      "content": "Yes"
    },
    {
      "role": "assistant",
      "content": "We place implants in the jawbone to act as artificial roots that can support dentures. We’d need to see your case before we can say whether they’re suitable for you. Roughly when would you like to come to Istanbul?"
    },
    {
      "role": "user",
      "content": "ASAP"
    },
    {
      "role": "assistant",
      "content": "We understand you’d like to come as soon as possible, Sam. Could you share your phone number in full international form, including the country code? We call from abroad and can’t reach a number written only in local form."
    },
    {
      "role": "user",
      "content": "+442079460958"
    },
    {
      "role": "assistant",
      "content": "Thanks, we’ve got your number. What dates or month are you planning to travel to Istanbul?"
    },
    {
      "role": "user",
      "content": "Still i don’t know"
    },
    {
      "role": "assistant",
      "content": "That’s okay—you don’t need to know your dates yet. Our packages include a 5-star hotel and VIP transportation from the airport and for appointments."
    },
    {
      "role": "user",
      "content": "Great"
    },
    {
      "role": "assistant",
      "content": "We’re glad that helps, Sam. Could you share photos of your teeth or gums, or a recent dental X-ray if you have one? A photo is fine."
    },
    {
      "role": "user",
      "content": "[Photo attached: tenant/session/photo.jpg]"
    },
    {
      "role": "assistant",
      "content": "Thanks for sharing the photo. How long would you be able to stay in Istanbul on each visit?"
    },
    {
      "role": "user",
      "content": "As long as it requires"
    },
    {
      "role": "assistant",
      "content": "That flexibility is helpful.\n\nIs there anything you'd like to know more about?"
    },
    {
      "role": "user",
      "content": "Price"
    },
    {
      "role": "assistant",
      "content": "Sam, we don’t have a confirmed price for your treatment; our team will confirm it.\n\nDo you have any health conditions or take any medication we should know about?"
    }
  ]
};
