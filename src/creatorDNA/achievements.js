/**
 * Creator DNA achievement catalogue.
 * These are definitions only. Completion and XP must be confirmed by trusted backend events.
 */
export const CREATOR_DNA_ACHIEVEMENTS = [
  { id: "first_publish", title: "First Signal", description: "Publish your first original post.", xp: 25, event: "post.published" },
  { id: "five_publishes", title: "Rising Creator", description: "Publish five eligible posts.", xp: 50, event: "creator.publish_milestone.5" },
  { id: "first_collab", title: "Connected DNA", description: "Complete your first accepted collaboration.", xp: 50, event: "collaboration.completed" },
  { id: "ten_collabs", title: "Creative Network", description: "Complete ten eligible collaborations.", xp: 150, event: "creator.collaboration_milestone.10" },
  { id: "community_100", title: "Community Signal", description: "Reach 100 verified followers.", xp: 100, event: "creator.followers_milestone.100" },
  { id: "community_1000", title: "Creator Beacon", description: "Reach 1,000 verified followers.", xp: 300, event: "creator.followers_milestone.1000" }
];

export function getCreatorDnaAchievement(id) {
  return CREATOR_DNA_ACHIEVEMENTS.find(item => item.id === id) || null;
}
