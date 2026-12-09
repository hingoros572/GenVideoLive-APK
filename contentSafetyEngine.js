export const SAFETY_CHECKS = [
  { id:"video", title:"Video safety review", detail:"Uploaded videos can be submitted for a safety review." },
  { id:"audio", title:"Audio safety review", detail:"Audio and spoken content can be submitted for a safety review." },
  { id:"reports", title:"User reports", detail:"User reports are saved for review by the support team." }
];
export function buildSafetyQueueItem({userId,username,category,description,targetUrl}) {
  if(!userId) throw new Error("Login required.");
  if(!String(category||"").trim()) throw new Error("Report category select karein.");
  if(!String(description||"").trim()) throw new Error("Report ki details likhein.");
  return {userId:String(userId),username:String(username||"User").slice(0,40),category:String(category).slice(0,80),description:String(description).trim().slice(0,4000),targetUrl:String(targetUrl||"").trim().slice(0,1000),status:"pending",createdAt:Date.now()};
}