#!/usr/bin/env python3
"""Writes the made-up demo data in demo/fixtures/. Every business, phone, email and site is fictional."""
import json, csv, io, random
random.seed(7)
import os
D=os.path.join(os.path.dirname(os.path.abspath(__file__)),'fixtures')+'/'
# Every business, phone, email and site here is made up. Phone numbers use ranges reserved for fiction
# (UK 0161 496 0xxx, US 555-01xx); the Indian and UAE numbers are placeholders; sites use the .example TLD.
Q = [
 ("resorts in Ganpatipule", [
  ("gp-001","Konkan Tide Beach Resort","Resort","Ganpatipule","+91 90000 10001","konkantide.example","",412,4.3),
  ("gp-002","Sagar Kinara Cottages","Cottage rental","Ganpatipule","+91 90000 10002","","",188,4.5),
  ("gp-003","Blue Lagoon Homestay","Homestay","Ganpatipule","+91 90000 10003","bluelagoonstay.example","",96,4.6),
  ("gp-004","MTDC Holiday Resort","Resort","Ganpatipule","+91 90000 10004","mtdc-resort.example","",2310,4.1),
  ("gp-005","Coconut Grove Villas","Villa","Ganpatipule","+91 90000 10005","","",22,4.8),
 ]),
 ("dental clinics in Dubai", [
  ("dx-101","Marina Smile Dental Clinic","Dental clinic","Dubai","+971 4 000 0101","marinasmile.example","hello@marinasmile.example",640,4.8),
  ("dx-102","Pearl Bright Dental Centre","Dental clinic","Dubai","+971 4 000 0102","pearlbright.example","",215,4.7),
  ("dx-103","Jumeirah Family Dentists","Dental clinic","Dubai","+971 4 000 0103","jfd.example","care@jfd.example",58,4.4),
  ("dx-104","Al Noor Dental","Dental clinic","Dubai","","alnoordental.example","",140,4.2),
 ]),
 ("physiotherapy clinics in Manchester", [
  ("mc-201","Northern Quarter Physio","Physiotherapist","Manchester","+44 161 496 0201","nqphysio.example","bookings@nqphysio.example",233,4.9),
  ("mc-202","Ancoats Sports Injury Clinic","Physiotherapist","Manchester","+44 161 496 0202","ancoatssic.example","info@ancoatssic.example",121,4.7),
  ("mc-203","Didsbury Back Care","Physiotherapist","Manchester","+44 161 496 0203","didsburyback.example","",77,4.6),
  ("mc-204","Spinal Plus (Chain)","Physiotherapist","Manchester","+44 161 496 0204","spinalplus.example","contact@spinalplus.example",980,4.0),
 ]),
 ("coaching classes in Ratnagiri", [
  ("rt-301","Shree Samarth Science Academy","Coaching center","Ratnagiri","+91 90000 30001","samarthacademy.example","",156,4.6),
  ("rt-302","Pathfinder JEE Classes","Coaching center","Ratnagiri","+91 90000 30002","","",64,4.4),
  ("rt-303","Bright Minds Tuition","Tutoring service","Ratnagiri","+91 90000 30003","","",31,4.9),
 ]),
 ("plumbers in Austin", [
  ("au-401","Lone Star Leak Pros","Plumber","Austin","+1 512 555 0141","lonestarleak.example","service@lonestarleak.example",318,4.8),
  ("au-402","Barton Creek Plumbing","Plumber","Austin","+1 512 555 0142","bartoncreekplumbing.example","",205,4.6),
 ]),
]
hdr=["place_id","title","category","complete_address","address","phone","website","emails","review_count","review_rating","link"]
queries=[]
for i,(q,rows) in enumerate(Q):
    s=io.StringIO(); w=csv.writer(s); w.writerow(hdr)
    for pid,name,cat,city,ph,site,mail,rev,rat in rows:
        w.writerow([pid,name,cat,json.dumps({"city":city}),city,ph,("https://"+site) if site else "",json.dumps([mail]) if mail else "",rev,rat,"https://maps.google.com/?cid=demo-"+pid])
    open(D+f'csv/q{i+1}.csv','w').write(s.getvalue())
    queries.append({"query":q,"lastRun":"" if i<3 else "2026-12-09","csv":f"csv/q{i+1}.csv"})
queries.append({"query":"banquet halls in Chiplun","lastRun":"2026-12-15","csv":None,"failed":True})
json.dump(queries,open(D+'queries.json','w'),indent=1)
json.dump([{"placeId":"gp-003"}],open(D+'existing-leads.json','w'),indent=1)  # already in the sheet from an earlier run

old='<html><head><title>{n}</title></head><body><h1>{n}</h1><p>Call us to book.</p><footer>© 2019 {n}</footer></body></html>'
modern='<html><head><meta name="viewport" content="width=device-width"><title>{n}</title></head><body><h1>{n}</h1><form>Enquire</form><a>Book online</a><footer>© 2026 {n}</footer></body></html>'
W={
 "https://konkantide.example":{"statusCode":200,"headers":{},"body":old.format(n="Konkan Tide")},
 "https://mtdc-resort.example":{"statusCode":200,"headers":{},"body":modern.format(n="MTDC")},
 "https://marinasmile.example":{"statusCode":200,"headers":{},"body":modern.format(n="Marina Smile")},
 "https://pearlbright.example":{"error":{"message":"certificate has expired","code":"CERT_HAS_EXPIRED"}},
 "https://jfd.example":{"statusCode":200,"headers":{},"body":old.format(n="Jumeirah Family Dentists")},
 "https://nqphysio.example":{"statusCode":200,"headers":{},"body":modern.format(n="Northern Quarter Physio")},
 "https://ancoatssic.example":{"statusCode":503,"headers":{"server":"nginx"},"body":""},
 "https://didsburyback.example":{"statusCode":200,"headers":{},"body":old.format(n="Didsbury Back Care")},
 "https://spinalplus.example":{"statusCode":200,"headers":{},"body":modern.format(n="Spinal Plus")},
 "https://samarthacademy.example":{"error":{"message":"getaddrinfo ENOTFOUND","code":"ENOTFOUND"}},
 "https://lonestarleak.example":{"statusCode":200,"headers":{},"body":old.format(n="Lone Star Leak Pros")},
 "https://bartoncreekplumbing.example":{"statusCode":200,"headers":{},"body":modern.format(n="Barton Creek")},
}
json.dump(W,open(D+'websites.json','w'),indent=1)

IN="I'm Chaitanya from Chiplun, I build websites for local businesses"
INA="I'm Chaitanya from Chiplun, I build websites and automations for local businesses"
S={
 "gp-001":(9,"412 reviews, resort guests book online, site looks outdated (2019 footer, not mobile-friendly)",f"Hi Konkan Tide team, {IN}. Your 412 reviews deserve a fast mobile site with direct booking enquiries. Could I show you a quick idea?"),
 "gp-002":(8,"188 reviews and no website: guests can only find it through Maps",f"Hi Sagar Kinara Cottages, {IN}. Guests love you (188 reviews) but can't find a website to book from. Could I share a simple idea?"),
 "gp-004":(2,"Government-run resort chain; will not buy from a freelancer",f"Hi MTDC team, {IN}."),
 "dx-101":(8,"640 reviews, good site; clinics get many enquiries, fits the automation",f"Hi Marina Smile team, {INA}. With 640 reviews you must get a lot of enquiries. Want every one answered instantly on WhatsApp, even after hours?"),
 "dx-102":(7,"215 reviews, site has an expired certificate so browsers warn visitors",f"Hi Pearl Bright team, {IN}. Your site shows a security warning to visitors right now. Could I help you fix that and modernise it?"),
 "dx-103":(6,"58 reviews, outdated site, has an email",f"Hi Jumeirah Family Dentists, {IN}. Your site still shows a 2019 footer and isn't mobile-friendly. Open to a quick idea?"),
 "mc-201":(9,"233 reviews, 4.9, good site with booking; clinic fits the enquiry automation","Hi Northern Quarter Physio team,\n\nI'm Chaitanya, I build lead-response automations for clinics. With 233 reviews, you likely get enquiries at all hours. I can make sure each one gets an instant reply and a follow-up, so none go cold.\n\nWould a two-minute demo be useful?"),
 "mc-202":(7,"121 reviews, website returns errors right now","Hi Ancoats Sports Injury Clinic team,\n\nI'm Chaitanya, a web developer. I tried your website today and it returned an error, so new patients may not reach you. I build fast, mobile-friendly clinic sites.\n\nCould I send a quick idea?"),
 "mc-204":(3,"Chain with a marketing team; unlikely buyer","Hi Spinal Plus team,\n\nI'm Chaitanya, a web developer.\n\nOpen to an idea?"),
 "rt-301":(8,"156 reviews, website does not load; admissions season enquiries",f"Hi Shree Samarth Science Academy, {IN}. Your website isn't loading right now, during admissions season. Could I help you get it back up and taking enquiries?"),
 "rt-302":(7,"64 reviews, no website; coaching classes win students online",f"Hi Pathfinder JEE Classes, {IN}. Parents search online before choosing a class, and you don't have a site yet. Could I share a quick idea?"),
 "rt-303":(5,"Only 31 reviews, small one-person tuition",f"Hi Bright Minds Tuition, {IN}. Would a simple website help you get more students?"),
 "au-401":(8,"318 reviews, outdated site, emergency jobs depend on fast replies","Hi Lone Star Leak Pros team,\n\nI'm Chaitanya, I build websites and lead-response automations. Your site isn't mobile-friendly, and most emergency plumbing searches happen on phones. I can make it fast and route every enquiry to you instantly.\n\nWorth a quick look?"),
}
json.dump({k:{"score":v[0],"reason":v[1],"opener":v[2]} for k,v in S.items()},open(D+'scores.json','w'),indent=1)

def tr(site, found):
    t=[]
    if site: t.append({"tool":"inspect_website","input":json.dumps({"url":"https://"+site}),"observation":found})
    t.append({"tool":"check_draft","input":"first_message","observation":'{"pass":true,"issues":[]}'})
    t.append({"tool":"check_draft","input":"follow_up_day3","observation":'{"pass":true,"issues":[]}'})
    t.append({"tool":"check_draft","input":"follow_up_day7","observation":'{"pass":true,"issues":[]}'})
    return t
A={
 "gp-001":{"route":"whatsapp_now","priority":"high","confidence":0.88,"route_reason":"Busy resort, booking by phone only, site not mobile-friendly","evidence":["Site footer says 2019","No booking or enquiry form on the site","No viewport tag, so it breaks on phones","412 Google reviews"],
   "first_message":f"Hi Konkan Tide team, {IN}. Your 412 reviews deserve a mobile site where guests can send booking enquiries directly. Could I show you a quick idea?",
   "follow_up_day3":"Hi Konkan Tide team, one idea: a simple page with room photos and a WhatsApp enquiry button, so weekend guests book you before the next resort.",
   "follow_up_day7":"Last note from me, Konkan Tide team. Happy to make a free mock-up of your new home page so you can see it first. Interested?",
   "crm_note":"Resort, 412 reviews, outdated site, no enquiry form. Pitch: mobile site with WhatsApp enquiries.","trace":tr("konkantide.example","Konkan Tide. Call us to book. © 2019 Konkan Tide")},
 "gp-002":{"route":"whatsapp_now","priority":"high","confidence":0.82,"route_reason":"No website at all, strong reviews","evidence":["No website listed on Maps","188 reviews, 4.5 rating"],
   "first_message":f"Hi Sagar Kinara Cottages, {IN}. Guests love you (188 reviews) but can't find a website to book from. Could I share a simple idea?",
   "follow_up_day3":"Hi Sagar Kinara team, a one-page site with your cottages, prices you choose to show and a WhatsApp button would let Pune and Mumbai guests book ahead.",
   "follow_up_day7":"Last note from me. If a website is not a priority now, no problem at all. Would it help if I sent a sample for a cottage like yours?",
   "crm_note":"Cottages, no website, 188 reviews. Pitch: one-page site + WhatsApp enquiries.","trace":tr("","")},
 "dx-101":{"route":"whatsapp_now","priority":"high","confidence":0.79,"route_reason":"High enquiry volume clinic with a good site: sell the instant-reply automation","evidence":["Site has an enquiry form and online booking","640 reviews, 4.8 rating"],
   "first_message":f"Hi Marina Smile team, {INA}. With 640 reviews you must get many enquiries. Want each one answered instantly on WhatsApp, even after hours?",
   "follow_up_day3":"Hi Marina Smile team, one idea: every form enquiry gets a WhatsApp reply in seconds with your available slots, and a reminder the next day if they don't book.",
   "follow_up_day7":"Last note from me, Marina Smile team. I can set up a two-week trial on your enquiry form so you see the replies yourself. Worth a chat?",
   "crm_note":"Dental clinic, Dubai, 640 reviews, good site with booking. Pitch: lead-response automation.","trace":tr("marinasmile.example","Marina Smile. Enquire. Book online. © 2026")},
 "dx-102":{"route":"call_first","priority":"medium","confidence":0.64,"route_reason":"Expired certificate is urgent and easier to explain on a call","evidence":["inspect_website failed: certificate has expired","215 reviews"],
   "first_message":f"Hi Pearl Bright team, {IN}. Your site shows a security warning to visitors right now, only ₹4,999 to fix it this week. Could I help?",
   "follow_up_day3":"Hi Pearl Bright team, browsers show patients a warning page before your site loads. I can renew the certificate and refresh the design.",
   "follow_up_day7":"Last note from me, Pearl Bright team. Happy to show you what patients see today and how a fixed site would look. Interested?",
   "crm_note":"Dental clinic, Dubai, expired SSL certificate. Call first.","trace":[{"tool":"inspect_website","input":'{"url":"https://pearlbright.example"}',"observation":"Error: certificate has expired"},{"tool":"check_draft","input":"first_message","observation":'{"pass":false,"issues":[{"check":"no_prices","severity":"block"}]}'}]},
 "dx-103":{"route":"email_now","priority":"medium","confidence":0.71,"route_reason":"Has an email and an outdated site","evidence":["Footer says 2019","No viewport tag","58 reviews"],
   "first_message":"Hi Jumeirah Family Dentists team,\n\nI'm Chaitanya, a web developer. Your site still shows a 2019 footer and isn't mobile-friendly, and most patients search on their phones. I build fast, modern clinic sites with online enquiries.\n\nWould a quick mock-up be useful?",
   "follow_up_day3":"Hi again, one idea for Jumeirah Family Dentists: a mobile page with your services and an enquiry button that reaches you on WhatsApp.",
   "follow_up_day7":"Last note from me. If now is not the time, no problem. Shall I send a free sketch of a new home page?",
   "crm_note":"Dental clinic, outdated site, email available.","trace":tr("jfd.example","Jumeirah Family Dentists. Call us to book. © 2019")},
 "mc-201":{"route":"email_now","priority":"high","confidence":0.86,"route_reason":"Top-rated clinic with a booking site; automation fits","evidence":["Site has online booking and an enquiry form","233 reviews, 4.9"],
   "first_message":S["mc-201"][2],
   "follow_up_day3":"Hi again, one idea for Northern Quarter Physio: an instant reply to every enquiry with your next three free slots, and a nudge the next day if they don't book.",
   "follow_up_day7":"Last note from me. I can run it on your enquiry form for two weeks so you can see the replies yourself. Worth a short call?",
   "crm_note":"Physio, Manchester, 233 reviews, booking site. Pitch: lead-response automation.","trace":tr("nqphysio.example","Northern Quarter Physio. Enquire. Book online. © 2026")},
 "mc-202":{"route":"email_now","priority":"medium","confidence":0.55,"route_reason":"Site errors today, but it may be a short outage","evidence":["Website returned 503 when checked","121 reviews"],
   "first_message":S["mc-202"][2],
   "follow_up_day3":"Hi again, I checked your site once more for Ancoats Sports Injury Clinic. Want me to send what patients see when it fails?",
   "follow_up_day7":"Last note from me. If the site is already fixed, ignore this. Otherwise, shall I share a quick plan?",
   "crm_note":"Physio, site returning 503 on the day of the check. Confirm before sending.","trace":tr("ancoatssic.example","503 Service Unavailable")},
 "rt-301":{"route":"whatsapp_now","priority":"high","confidence":0.84,"route_reason":"Admissions season and the website is down","evidence":["inspect_website failed: domain not found","156 reviews, 4.6"],
   "first_message":S["rt-301"][2],
   "follow_up_day3":"Hi Shree Samarth team, parents searching for science classes land on a dead link today. I can put up a simple admissions page within days.",
   "follow_up_day7":"Last note from me. Happy to make a free sample admissions page for your academy. Shall I?",
   "crm_note":"Coaching academy, website down, admissions season.","trace":[{"tool":"inspect_website","input":'{"url":"https://samarthacademy.example"}',"observation":"Error: getaddrinfo ENOTFOUND"}]+tr("","")},
 "rt-302":{"route":"nurture","priority":"low","confidence":0.66,"route_reason":"Good fit but smaller; better after the season","evidence":["No website","64 reviews"],
   "first_message":S["rt-302"][2],
   "follow_up_day3":"Hi Pathfinder team, a simple page with your results and batch timings would help parents compare classes online.",
   "follow_up_day7":"Last note from me. If a website is on your list for next year, I'm happy to help when you're ready.",
   "crm_note":"JEE classes, no site. Nurture: revisit in January.","trace":tr("","")},
 "au-401":{"route":"email_now","priority":"high","confidence":0.8,"route_reason":"Emergency trade, outdated site, many reviews","evidence":["Footer says 2019","No viewport tag","318 reviews"],
   "first_message":S["au-401"][2],
   "follow_up_day3":"Hi again, one idea for Lone Star Leak Pros: a click-to-call emergency page that texts you every enquiry the moment it lands.",
   "follow_up_day7":"Last note from me. Shall I send a free mock-up of a phone-first home page?",
   "crm_note":"Plumber, Austin, outdated site. Pitch: mobile site + instant enquiry routing.","trace":tr("lonestarleak.example","Lone Star Leak Pros. Call us. © 2019")},
}
json.dump(A,open(D+'agent.json','w'),indent=1)

# 13 earlier daily runs for the charts (made up, shaped like real RunLog rows).
hist=[]
for i in range(13):
    day=f"2026-12-{3+i:02d}"
    scraped=random.randint(160,260); filt=int(scraped*random.uniform(.32,.45)); kept=int(filt*random.uniform(.55,.75)); written=min(kept, random.randint(9,17))
    tin=written*random.randint(170,210)+900; tout=written*random.randint(60,80)
    hist.append({"runId":str(1000+i),"date":day,"trigger":"webhook","queries":15,"failedQueries":random.choice([0,0,0,1,1,2]),"scraped":scraped,"filtered":filt,"kept":kept,
      "scored":written-(1 if i==6 else 0),"written":written,"india":3,"scoreErrors":1 if i==6 else 0,"llmCalls":1,"tokensIn":tin,"tokensOut":tout,
      "agentReviewed":min(8,written) if i>=8 else 0,"agentNeedsReview":random.randint(1,3) if i>=8 else 0,"agentError":"","topLead":"","durationSec":random.randint(540,1080),"timeSavedMin":filt+written*4})
json.dump(hist,open(D+'runlog-history.json','w'),indent=1)
json.dump([
 {"time":"2026-12-09T03:42:10+05:30","workflow":"Lead Engine","executionId":"1006","node":"Score and Rank Leads","message":"The service is currently unavailable (503). Leads written unscored, marked for review."},
 {"time":"2026-12-12T03:31:55+05:30","workflow":"Lead Engine","executionId":"1009","node":"Create Scrape Job","message":"connect ECONNREFUSED gmaps:8080 (scraper container was stopped)"},
],open(D+'errors.json','w'),indent=1)
print("ok")
