// How a PM of either engine fills payload.activity. The studio types these
// sentences beside the characters; reportedActivity() cuts what is too long.
export const ACTIVITY_GUIDE = `Include payload.activity in every progress report so the dashboard can show, in words, the work underway: one entry for each activity still running, [] while waiting. Each entry has role, doing and optionally thought, done and total.
- role: "pm" (planning), "designer" (visual direction), "developer" (implementation), "image" (image jobs), "look" (screen checks), "seo", "security" (review).
- doing: what is being worked on right now, one Korean sentence of at most 40 characters in plain 해요체, naming the actual section, picture or check ("이야기 구역 사진 두 장을 나란히 놓고 있어요"). Only work that is really underway: nothing finished, nothing planned.
- thought: the decision behind it and its reason, at most 50 characters ("문 여는 시간을 먼저 찾는 손님이라 첫 화면에 뒀어요"). Leave it out when there was no decision to tell.
- done and total: only for work you can count, such as 3 of 8 images.
Write doing and thought for the person who asked for the site: no file names, paths, URLs, job IDs, commands or tool names. result stays the factual one-line record.`;
// The entry each task's report example starts from.
export const activityExample = (role: string) => [
  {
    role,
    doing: "REPLACE_WITH_WHAT_THIS_ROLE_IS_DOING_NOW",
    thought: "REPLACE_WITH_THE_DECISION_AND_WHY_OR_REMOVE",
  },
];
