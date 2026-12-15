import React, { useEffect, useMemo, useState } from "react";
import { View, Text, ScrollView, TouchableOpacity, TextInput, ActivityIndicator, Alert, StyleSheet } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Ionicons } from "@expo/vector-icons";

const BG = "#10101a", CARD = "#1c1c2b", CARD2 = "#25253a", PINK = "#ff315f", MAGENTA = "#ff4fc8", GOLD = "#e7b94b", GREEN = "#38d996", WHITE = "#fff", MUTED = "#aaaabd";
const money = value => "$" + Number(value || 0).toFixed(2);

export default function WalletEngineScreen({ user, onBack }) {
  const [wallet, setWallet] = useState({ coins: 0, available: 0, lifetime: 0, transactions: [], withdrawals: [] });
  const [loading, setLoading] = useState(true);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("Payoneer");
  const [destination, setDestination] = useState("");
  const [saving, setSaving] = useState(false);
  const storageKey = useMemo(() => "genVideoLive.wallet.preview.v1." + String(user?.id || "guest"), [user?.id]);

  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(storageKey).then(raw => {
      if (!active) return;
      try { if (raw) setWallet({ ...{ coins: 0, available: 0, lifetime: 0, transactions: [], withdrawals: [] }, ...JSON.parse(raw) }); }
      catch (_) {}
      setLoading(false);
    }).catch(() => setLoading(false));
    return () => { active = false; };
  }, [storageKey]);

  const persist = async next => {
    setWallet(next);
    await AsyncStorage.setItem(storageKey, JSON.stringify(next));
  };

  const submitWithdrawal = async () => {
    const value = Number(amount);
    if (!Number.isFinite(value) || value <= 0) return Alert.alert("Invalid amount", "Withdrawal amount enter karein.");
    if (value > Number(wallet.available || 0)) return Alert.alert("Insufficient balance", "Available earning se zyada withdrawal nahi ho sakta.");
    if (!destination.trim()) return Alert.alert("Payout details", "Apna Payoneer email ya approved payout detail enter karein.");
    setSaving(true);
    try {
      const item = { id: "WR-" + Date.now(), amount: value, method, destination: destination.trim(), status: "Pending review", createdAt: Date.now() };
      const next = { ...wallet, available: Number(wallet.available || 0) - value, withdrawals: [item, ...(wallet.withdrawals || [])], transactions: [{ id: item.id, type: "Withdrawal request", amount: -value, status: "Pending review", createdAt: item.createdAt }, ...(wallet.transactions || [])] };
      await persist(next);
      setAmount(""); setDestination(""); setWithdrawOpen(false); setHistoryOpen(true);
      Alert.alert("Request saved", "Yeh demo withdrawal request hai. Abhi koi payment send nahi hui.");
    } catch (e) { Alert.alert("Wallet error", e?.message || "Request save nahi hui."); }
    finally { setSaving(false); }
  };

  const SectionRow = ({ icon, title, subtitle, color = MAGENTA, onPress }) => (
    <TouchableOpacity style={s.sectionRow} onPress={onPress} activeOpacity={0.8}>
      <View style={[s.sectionIcon, { backgroundColor: color + "20" }]}><Ionicons name={icon} size={20} color={color} /></View>
      <View style={{ flex: 1 }}><Text style={s.sectionTitle}>{title}</Text><Text style={s.sectionSub}>{subtitle}</Text></View>
      <Ionicons name="chevron-forward" size={19} color={MUTED} />
    </TouchableOpacity>
  );

  if (loading) return <View style={s.root}><ActivityIndicator color={MAGENTA} size="large" /></View>;

  return (
    <View style={s.root}>
      <View style={s.header}>
        <TouchableOpacity onPress={onBack} style={s.back}><Ionicons name="arrow-back" size={23} color={WHITE}/></TouchableOpacity>
        <View style={{ flex: 1 }}><Text style={s.brand}>GEN VIDEO LIVE</Text><Text style={s.heading}>My Wallet</Text></View>
        <View style={s.headerMark}><Ionicons name="wallet" size={21} color={GOLD}/></View>
      </View>
      <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
        <View style={s.balanceCard}>
          <View style={s.balanceTop}><Text style={s.eyebrow}>TOTAL AVAILABLE EARNINGS</Text><View style={s.liveDot}/></View>
          <Text style={s.balance}>{money(wallet.available)}</Text>
          <View style={s.balanceBottom}>
            <View><Text style={s.miniLabel}>LIFETIME EARNINGS</Text><Text style={s.miniValue}>{money(wallet.lifetime)}</Text></View>
            <View style={s.balanceDivider}/>
            <View><Text style={s.miniLabel}>COINS BALANCE</Text><Text style={s.miniValue}>{Number(wallet.coins || 0).toLocaleString()} Coins</Text></View>
          </View>
        </View>

        <View style={s.actionRow}>
          <TouchableOpacity style={s.withdrawButton} onPress={() => setWithdrawOpen(v => !v)}>
            <Ionicons name="arrow-down-circle-outline" size={21} color={WHITE}/><Text style={s.withdrawText}>Withdraw</Text>
          </TouchableOpacity>
          <TouchableOpacity style={s.historyButton} onPress={() => setHistoryOpen(v => !v)}>
            <Ionicons name="time-outline" size={21} color={WHITE}/><Text style={s.withdrawText}>History</Text>
          </TouchableOpacity>
        </View>

        {withdrawOpen && <View style={s.panel}>
          <Text style={s.panelTitle}>Withdraw Earnings</Text>
          <Text style={s.fieldLabel}>AMOUNT (USD)</Text>
          <TextInput value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0.00" placeholderTextColor="#77778a" style={s.input}/>
          <Text style={s.fieldLabel}>PAYOUT METHOD</Text>
          <View style={s.methodRow}>{["Payoneer", "Bank"].map(x => <TouchableOpacity key={x} onPress={() => setMethod(x)} style={[s.methodChip, method === x && s.methodActive]}><Text style={[s.methodText, method === x && { color: WHITE }]}>{x}</Text></TouchableOpacity>)}</View>
          <Text style={s.fieldLabel}>{method === "Payoneer" ? "PAYONEER EMAIL" : "APPROVED BANK DETAILS"}</Text>
          <TextInput value={destination} onChangeText={setDestination} placeholder={method === "Payoneer" ? "Your Payoneer email" : "Bank account details"} placeholderTextColor="#77778a" autoCapitalize="none" style={s.input}/>
          <Text style={s.notice}>Withdrawal yahan sirf request ke taur par save hogi. Real payout provider approval aur secure server integration ke baad chalega.</Text>
          <View style={s.formButtons}><TouchableOpacity style={s.cancelBtn} onPress={() => setWithdrawOpen(false)}><Text style={s.cancelText}>Cancel</Text></TouchableOpacity><TouchableOpacity style={s.submitBtn} onPress={submitWithdrawal} disabled={saving}>{saving ? <ActivityIndicator color={WHITE}/> : <Text style={s.submitText}>Submit Request</Text>}</TouchableOpacity></View>
        </View>}

        <Text style={s.sectionHeading}>WALLET SERVICES</Text>
        <View style={s.sectionCard}>
          <SectionRow icon="cash-outline" title="Creator Earnings" subtitle="Live Gifts aur creator rewards" color={GREEN} onPress={() => Alert.alert("Creator Earnings", "Approved Gifts aur rewards yahan record honge.")}/>
          <View style={s.separator}/>
          <SectionRow icon="logo-bitcoin" title="Coins Wallet" subtitle="Purchased Coins ka separate balance" color={GOLD} onPress={() => Alert.alert("Coins Wallet", "Coins balance creator cash earnings se alag rakha jayega.")}/>
          <View style={s.separator}/>
          <SectionRow icon="card-outline" title="Payout Accounts" subtitle="Payoneer aur approved bank methods" color="#62c8ff" onPress={() => Alert.alert("Payout Accounts", "Payout methods provider approval ke baad connect honge.")}/>
          <View style={s.separator}/>
          <SectionRow icon="receipt-outline" title="Withdrawal Requests" subtitle={(wallet.withdrawals || []).length + " request(s)"} color={MAGENTA} onPress={() => setHistoryOpen(true)}/>
        </View>

        {historyOpen && <View style={s.panel}>
          <View style={s.historyHeader}><Text style={s.panelTitle}>Transaction History</Text><TouchableOpacity onPress={() => setHistoryOpen(false)}><Ionicons name="close" size={21} color={MUTED}/></TouchableOpacity></View>
          {(wallet.transactions || []).length === 0 ? <View style={s.empty}><Ionicons name="receipt-outline" size={32} color={MUTED}/><Text style={s.emptyTitle}>No transactions yet</Text><Text style={s.emptySub}>Your wallet activity will appear here.</Text></View> : (wallet.transactions || []).map(item => <View key={item.id} style={s.transaction}><View style={{flex:1}}><Text style={s.sectionTitle}>{item.type}</Text><Text style={s.sectionSub}>{new Date(item.createdAt).toLocaleString()} · {item.status}</Text></View><Text style={[s.txAmount, { color: Number(item.amount) < 0 ? PINK : GREEN }]}>{Number(item.amount) < 0 ? "-" : "+"}{money(Math.abs(item.amount))}</Text></View>)}
          {(wallet.withdrawals || []).map(item => <View key={item.id} style={s.withdrawStatus}><Text style={s.sectionSub}>{item.id} · {item.method}</Text><Text style={s.statusText}>{item.status}</Text></View>)}
        </View>}

        <View style={s.security}><Ionicons name="shield-checkmark-outline" size={18} color={GREEN}/><Text style={s.securityText}>Secure wallet structure · Coins and cash earnings kept separate</Text></View>
        <Text style={s.footer}>Wallet preview · Real-money transactions are not enabled yet.</Text>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root:{flex:1,backgroundColor:BG}, header:{height:76,paddingHorizontal:17,flexDirection:"row",alignItems:"center",gap:12,borderBottomWidth:1,borderBottomColor:"#29293a"},
  back:{width:38,height:38,borderRadius:19,backgroundColor:CARD2,alignItems:"center",justifyContent:"center"},brand:{color:MAGENTA,fontSize:9,fontWeight:"900",letterSpacing:1.4},heading:{color:WHITE,fontSize:22,fontWeight:"900",marginTop:2},headerMark:{width:40,height:40,borderRadius:14,backgroundColor:"#e7b94b18",alignItems:"center",justifyContent:"center"},
  content:{padding:16,paddingBottom:40},balanceCard:{backgroundColor:CARD,borderRadius:22,padding:19,borderWidth:1,borderColor:"#3b3047"},balanceTop:{flexDirection:"row",alignItems:"center",justifyContent:"space-between"},eyebrow:{color:MUTED,fontSize:10,fontWeight:"800",letterSpacing:1},liveDot:{width:8,height:8,borderRadius:4,backgroundColor:GREEN},balance:{color:WHITE,fontSize:37,fontWeight:"900",marginTop:9},balanceBottom:{flexDirection:"row",alignItems:"center",marginTop:20,paddingTop:15,borderTopWidth:1,borderTopColor:"#373347"},miniLabel:{color:MUTED,fontSize:9,fontWeight:"800",letterSpacing:.5},miniValue:{color:WHITE,fontSize:15,fontWeight:"800",marginTop:5},balanceDivider:{width:1,height:34,backgroundColor:"#454052",marginHorizontal:22},
  actionRow:{flexDirection:"row",gap:10,marginTop:14},withdrawButton:{flex:1,backgroundColor:PINK,borderRadius:14,minHeight:50,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8},historyButton:{flex:1,backgroundColor:CARD2,borderRadius:14,minHeight:50,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8},withdrawText:{color:WHITE,fontWeight:"900",fontSize:14},
  sectionHeading:{color:MUTED,fontSize:10,fontWeight:"900",letterSpacing:1.2,marginTop:24,marginBottom:10},sectionCard:{backgroundColor:CARD,borderRadius:17,paddingHorizontal:13},sectionRow:{minHeight:70,flexDirection:"row",alignItems:"center",gap:12},sectionIcon:{width:40,height:40,borderRadius:13,alignItems:"center",justifyContent:"center"},sectionTitle:{color:WHITE,fontSize:14,fontWeight:"800"},sectionSub:{color:MUTED,fontSize:11,marginTop:4},separator:{height:1,backgroundColor:"#303044",marginLeft:52},
  panel:{backgroundColor:CARD,borderRadius:17,padding:15,marginTop:15,borderWidth:1,borderColor:"#393449"},panelTitle:{color:WHITE,fontSize:17,fontWeight:"900",marginBottom:14},fieldLabel:{color:MUTED,fontSize:9,fontWeight:"900",letterSpacing:1,marginTop:11,marginBottom:7},input:{backgroundColor:"#12121e",borderRadius:11,borderWidth:1,borderColor:"#38364b",paddingHorizontal:13,paddingVertical:12,color:WHITE,fontSize:14},methodRow:{flexDirection:"row",gap:8},methodChip:{borderWidth:1,borderColor:"#4a4357",borderRadius:10,paddingHorizontal:17,paddingVertical:9},methodActive:{backgroundColor:"#4b2449",borderColor:MAGENTA},methodText:{color:MUTED,fontSize:12,fontWeight:"800"},notice:{color:"#e7b94b",fontSize:10,lineHeight:16,marginTop:12},formButtons:{flexDirection:"row",gap:9,marginTop:15},cancelBtn:{flex:1,borderRadius:10,backgroundColor:CARD2,alignItems:"center",justifyContent:"center",paddingVertical:12},cancelText:{color:WHITE,fontWeight:"800"},submitBtn:{flex:1,borderRadius:10,backgroundColor:PINK,alignItems:"center",justifyContent:"center",paddingVertical:12},submitText:{color:WHITE,fontWeight:"900"},
  historyHeader:{flexDirection:"row",justifyContent:"space-between",alignItems:"center"},empty:{alignItems:"center",paddingVertical:22},emptyTitle:{color:WHITE,fontSize:13,fontWeight:"800",marginTop:8},emptySub:{color:MUTED,fontSize:11,marginTop:4},transaction:{flexDirection:"row",alignItems:"center",paddingVertical:12,borderBottomWidth:1,borderBottomColor:"#333044"},txAmount:{fontSize:14,fontWeight:"900"},withdrawStatus:{flexDirection:"row",justifyContent:"space-between",paddingVertical:9},statusText:{color:GOLD,fontSize:10,fontWeight:"900"},security:{flexDirection:"row",alignItems:"center",gap:8,marginTop:18,padding:12,backgroundColor:"#38d99612",borderRadius:12},securityText:{color:"#b8c6c1",fontSize:10,flex:1},footer:{color:"#77778a",fontSize:10,textAlign:"center",marginTop:15}
});