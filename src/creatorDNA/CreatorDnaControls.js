import React, { useEffect, useState } from "react";
import { ActivityIndicator, Alert, ScrollView, Switch, Text, TextInput, TouchableOpacity, View } from "react-native";
import {
  updateCreatorDna,
  inviteCreatorDnaCollaboration,
  respondCreatorDnaCollaboration,
  listCreatorDnaCollaborations
} from "./firebaseRepository";

const pink = "#ff4fc8";
const muted = "#aaaabd";

export default function CreatorDnaControls({ user, record, onRecordChange }) {
  const [busy, setBusy] = useState("");
  const [partnerUid, setPartnerUid] = useState("");
  const [collaborations, setCollaborations] = useState([]);
  const [loadingList, setLoadingList] = useState(false);

  const refresh = async () => {
    setLoadingList(true);
    try { setCollaborations(await listCreatorDnaCollaborations({ user })); }
    catch (error) { console.log("CREATOR DNA COLLAB LIST:", error?.message || error); }
    finally { setLoadingList(false); }
  };

  useEffect(() => { if (user?.token) refresh(); }, [user?.id, user?.token]);

  const saveSetting = async (patch, key) => {
    if (busy) return;
    setBusy(key);
    try {
      const next = await updateCreatorDna({ user, patch });
      onRecordChange?.(next);
    } catch (error) {
      Alert.alert("Creator DNA", String(error?.message || "Setting save nahi hui."));
    } finally { setBusy(""); }
  };

  const invite = async () => {
    const uid = partnerUid.trim();
    if (!uid || uid === user?.id) {
      Alert.alert("Collaboration", "Dusre creator ka valid account UID enter karein.");
      return;
    }
    setBusy("invite");
    try {
      await inviteCreatorDnaCollaboration({ user, partnerUid: uid });
      setPartnerUid("");
      await refresh();
      Alert.alert("Invitation sent", "Creator ko collaboration invitation bhej di gayi hai.");
    } catch (error) {
      Alert.alert("Collaboration", String(error?.message || "Invitation nahi bheji ja saki."));
    } finally { setBusy(""); }
  };

  const respond = async (item, accept) => {
    setBusy(item.id);
    try {
      await respondCreatorDnaCollaboration({ user, collaborationId: item.id, accept });
      await refresh();
    } catch (error) {
      Alert.alert("Collaboration", String(error?.message || "Invitation update nahi hui."));
    } finally { setBusy(""); }
  };

  const privacy = record?.privacy || {};
  const signature = record?.signature || {};
  return (
    <View style={{ marginHorizontal: 14, marginBottom: 12, padding: 14, borderRadius: 16, backgroundColor: "#1c1c2b", borderWidth: 1, borderColor: "#34344a" }}>
      <Text style={{ color: "#fff", fontSize: 13, fontWeight: "900", marginBottom: 10 }}>DNA PRIVACY & SIGNATURE</Text>
      {[
        ["Show DNA badge on public videos", "showDnaBadge", privacy.showDnaBadge !== false],
        ["Show evolution level", "showEvolution", privacy.showEvolution !== false]
      ].map(([label, key, value]) => (
        <View key={key} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 6 }}>
          <Text style={{ color: "#e7e7f0", fontSize: 11, flex: 1 }}>{label}</Text>
          <Switch value={value} onValueChange={next => saveSetting({ privacy: { [key]: next } }, key)} trackColor={{ false: "#45455a", true: "#a33b83" }} thumbColor={value ? pink : "#d0d0d8"} />
        </View>
      ))}
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 6 }}>
        <View style={{ flex: 1, paddingRight: 8 }}>
          <Text style={{ color: "#e7e7f0", fontSize: 11 }}>Visible DNA signature on new videos</Text>
          <Text style={{ color: muted, fontSize: 9, marginTop: 2 }}>Signature watermark video par show hogi.</Text>
        </View>
        <Switch value={signature.enabled === true} onValueChange={next => saveSetting({ signature: { enabled: next } }, "signature")} trackColor={{ false: "#45455a", true: "#a33b83" }} thumbColor={signature.enabled ? pink : "#d0d0d8"} />
      </View>

      <View style={{ height: 1, backgroundColor: "#34344a", marginVertical: 12 }} />
      <Text style={{ color: "#fff", fontSize: 13, fontWeight: "900" }}>UNLOCKED ACHIEVEMENTS</Text>
      {Object.keys(record?.achievements || {}).length === 0 ? (
        <Text style={{ color: muted, fontSize: 10, marginTop: 7 }}>Achievements unlock honay par yahan show honge.</Text>
      ) : (
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 8 }}>
          {Object.entries(record.achievements).map(([id, item]) => (
            <View key={id} style={{ paddingHorizontal: 9, paddingVertical: 6, borderRadius: 10, backgroundColor: "rgba(231,185,75,0.12)", borderWidth: 1, borderColor: "#8e7132" }}>
              <Text style={{ color: "#e7b94b", fontSize: 9, fontWeight: "900" }}>{item.title || id}</Text>
              <Text style={{ color: muted, fontSize: 8, marginTop: 2 }}>+{Number(item.xp || 0)} XP</Text>
            </View>
          ))}
        </View>
      )}
      <View style={{ height: 1, backgroundColor: "#34344a", marginVertical: 12 }} />
      <Text style={{ color: "#fff", fontSize: 13, fontWeight: "900" }}>CREATOR COLLABORATIONS</Text>
      <Text style={{ color: muted, fontSize: 10, marginTop: 4 }}>Creator ka account UID enter karke collaboration invite bhejein.</Text>
      <View style={{ flexDirection: "row", gap: 8, marginTop: 9 }}>
        <TextInput value={partnerUid} onChangeText={setPartnerUid} placeholder="Creator account UID" placeholderTextColor="#77778b" autoCapitalize="none" style={{ flex: 1, minWidth: 0, color: "#fff", backgroundColor: "#11111c", borderRadius: 10, borderWidth: 1, borderColor: "#414158", paddingHorizontal: 10, paddingVertical: 9, fontSize: 11 }} />
        <TouchableOpacity disabled={!!busy} onPress={invite} style={{ paddingHorizontal: 13, justifyContent: "center", borderRadius: 10, backgroundColor: "#a83283" }}>
          <Text style={{ color: "#fff", fontSize: 10, fontWeight: "900" }}>{busy === "invite" ? "..." : "INVITE"}</Text>
        </TouchableOpacity>
      </View>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 12 }}>
        <Text style={{ color: "#e7e7f0", fontSize: 11, fontWeight: "800" }}>Invitations & connections</Text>
        <TouchableOpacity onPress={refresh}><Text style={{ color: pink, fontSize: 10, fontWeight: "800" }}>REFRESH</Text></TouchableOpacity>
      </View>
      {loadingList ? <ActivityIndicator color={pink} style={{ marginTop: 10 }} /> : null}
      {!loadingList && collaborations.length === 0 ? <Text style={{ color: muted, fontSize: 10, marginTop: 8 }}>Abhi koi collaboration nahi hai.</Text> : null}
      {collaborations.map(item => {
        const incoming = item.inviteeUid === user?.id && item.status === "pending";
        const other = item.inviterUid === user?.id ? item.inviteeUid : item.inviterUid;
        return (
          <View key={item.id} style={{ marginTop: 8, padding: 10, borderRadius: 10, backgroundColor: "#11111c" }}>
            <Text style={{ color: "#fff", fontSize: 10, fontWeight: "800" }}>{incoming ? "Invitation from" : "Creator"}: {String(other || "").slice(0, 24)}</Text>
            <Text style={{ color: muted, fontSize: 9, marginTop: 3 }}>Status: {item.status}</Text>
            {incoming ? (
              <View style={{ flexDirection: "row", gap: 8, marginTop: 8 }}>
                <TouchableOpacity disabled={!!busy} onPress={() => respond(item, true)} style={{ padding: 7, borderRadius: 7, backgroundColor: "#167c58" }}><Text style={{ color: "#fff", fontSize: 9, fontWeight: "800" }}>ACCEPT</Text></TouchableOpacity>
                <TouchableOpacity disabled={!!busy} onPress={() => respond(item, false)} style={{ padding: 7, borderRadius: 7, backgroundColor: "#633047" }}><Text style={{ color: "#fff", fontSize: 9, fontWeight: "800" }}>DECLINE</Text></TouchableOpacity>
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
