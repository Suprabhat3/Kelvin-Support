// Handwritten scenarios for the public demo. Zero-only placeholders exercise
// masking without using anyone's contact or identity details.
function mail(id: string, time: string, subject: string, body: string) {
  return { id, received: "2026-12-11T" + time + ":00+05:30", subject, body };
}

function ticket(id: string, product: string, status: string, day?: string, slot?: string) {
  return { ticket: id, product, status, visit_date: day ? "2026-12-" + day : null, slot: slot ?? null };
}

export const demoSource = JSON.stringify({
  inbox: [
    mail("m01", "07:14", "Today's callout", "What time will the engineer arrive for SR-81012? I need to open the gate."),
    mail("m02", "07:37", "Returned kettle", "Can you check my refund for KH-92002? The return is complete."),
    mail("m03", "07:45", "Repair did not last", "SR-81003 is marked done but the dryer stopped working again. I may pursue legal action. Call 00000 00000."),
    mail("m04", "08:03", "SR-81004 ka update", "Repair ke liye technician kab aayega? Subah se wait kar raha hoon."),
    mail("m05", "08:16", "Planning my week", "Which visit date is on file for SR-81005?"),
    mail("m06", "08:39", "Supplier invoice", "The warehouse has received our shipment. Please arrange payment this week."),
    mail("m07", "09:02", "Checking in again", "SR-81012 is for today. Where is the engineer?"),
    mail("m08", "09:21", "Warranty documents", "Here is my Aadhaar 0000 0000 0000 for SR-81008. Is there a secure upload link?"),
    mail("m09", "09:48", "Oven inspection", "Please confirm the date booked against SR-81009 before I take leave."),
    mail("m10", "10:07", "Replacement filter", "Is there a status update for SR-81010?"),
    mail("m11", "10:24", "Burning odour near the fan", "The casing feels unusually hot. I have switched it off. What should I do?"),
    mail("m12", "10:44", "Service window", "When is my visit for SR-81011? I need to plan around a meeting."),
    mail("m13", "11:11", "Change of plans", "Please cancel SR-81013. We are moving house."),
    mail("m14", "11:33", "Part of the number is missing", "My receipt only shows SR-8101. Can you check my status?"),
    mail("m15", "12:01", "Still at the gate", "Nobody has come for SR-81012. Can you give me an update?"),
    mail("m16", "12:32", "Inventory software", "Could we schedule a demo of our barcode platform for your warehouse team?"),
    mail("m17", "13:10", "Tomorrow's appointment", "I have a piano lesson at noon. When is the visit for SR-81017?"),
    mail("m18", "13:39", "Return of KH-92018", "The collection was last week. Can I get my money back?"),
    mail("m19", "14:10", "Maintenance booking", "Please check the service date under SR-81019."),
    mail("m20", "14:49", "Visit feedback", "The engineer asked for cash outside the booking system for SR-81020. Can someone investigate?"),
    mail("m21", "15:24", "New repair request", "I have SR-81999 on my receipt. Is there an update yet?"),
    mail("m22", "16:03", "Checking the same booking", "Could you confirm the date against SR-81011 for our building manager?"),
    mail("m23", "16:38", "New dishwasher", "Do you offer installation on weekends if we buy from a retailer?"),
    mail("m24", "17:18", "Mixer ki service", "Mera booking number sr 81024 hai. Visit kab hoga?"),
  ],
  open_tickets_export: {
    exported_at: "2026-12-11T07:00:00+05:30",
    tickets: [
      ticket("SR-81003", "Dryer", "closed"),
      ticket("SR-81004", "Freezer", "unassigned"),
      ticket("SR-81005", "Dishwasher", "scheduled", "15", "11:00-13:00"),
      ticket("SR-81008", "Toaster", "open"),
      ticket("SR-81009", "Oven", "scheduled", "16", "10:00-12:00"),
      ticket("SR-81010", "Air purifier", "awaiting_part"),
      ticket("SR-81011", "Air cooler", "scheduled", "18", "09:30-11:30"),
      ticket("SR-81012", "Cooktop", "scheduled", "11", "11:30-13:30"),
      ticket("SR-81013", "Water heater", "scheduled", "13", "10:00-12:00"),
      ticket("SR-81017", "Washing machine", "scheduled", "12", "14:00-17:00"),
      ticket("SR-81019", "Chimney", "scheduled", "17", "15:00-18:00"),
      ticket("SR-81020", "Refrigerator", "closed"),
      ticket("SR-81024", "Mixer", "scheduled", "14", "10:30-12:30"),
    ],
  },
});
