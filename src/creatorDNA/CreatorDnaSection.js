import React, { useEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { loadOrCreateCreatorDna } from "./firebaseRepository";
import CreatorDnaProfileCard from "./CreatorDnaProfileCard";
import CreatorDnaControls from "./CreatorDnaControls";

/**
 * Authenticated profile section for the signed-in creator.
 * The Firebase UID and ID token are passed from the existing app session.
 * No XP is awarded here; evolution must be updated by trusted server logic.
 */
export default function CreatorDnaSection({
  user,
  username,
  databaseUrl,
  refreshKey = 0
}) {
  const [record, setRecord] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    if (!user?.id || !user?.token || !databaseUrl) {
      setRecord(null);
      setError("");
      setLoading(false);
      return () => { active = false; };
    }

    setLoading(true);
    setError("");
    loadOrCreateCreatorDna({ databaseUrl, user, username })
      .then(value => {
        if (active) setRecord(value);
      })
      .catch(reason => {
        if (active) setError(String(reason?.message || "Creator DNA load nahi ho saka."));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => { active = false; };
  }, [user?.id, user?.token, username, databaseUrl, refreshKey]);

  if (loading && !record) {
    return (
      <View style={{ paddingVertical: 18, alignItems: "center" }}>
        <ActivityIndicator color="#ff4fc8" />
        <Text style={{ color: "#aaaabd", fontSize: 11, marginTop: 8 }}>Creator DNA load ho raha hai...</Text>
      </View>
    );
  }

  if (error && !record) {
    return (
      <View style={{ marginHorizontal: 14, marginVertical: 10, padding: 12, borderRadius: 12, backgroundColor: "#1c1c2b", borderWidth: 1, borderColor: "#75405e" }}>
        <Text style={{ color: "#ff9ab7", fontSize: 12, fontWeight: "800" }}>Creator DNA abhi load nahi ho saka</Text>
        <Text style={{ color: "#aaaabd", fontSize: 10, marginTop: 5 }}>{error}</Text>
      </View>
    );
  }

  return (
    <View>
      <CreatorDnaProfileCard record={record} />
      {record ? <CreatorDnaControls user={user} record={record} onRecordChange={setRecord} /> : null}
    </View>
  );
}
