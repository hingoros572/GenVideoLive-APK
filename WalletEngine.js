import React, { useCallback, useEffect, useState } from "react";
import { View, Text, ScrollView, TouchableOpacity, TextInput, ActivityIndicator, Alert, StyleSheet, Linking } from "react-native";
import { Ionicons } from "@expo/vector-icons";

const BG = "#10101a", CARD = "#1c1c2b", CARD2 = "#25253a", PINK = "#ff315f", MAGENTA = "#ff4fc8", GOLD = "#e7b94b", GREEN = "#38d996", WHITE = "#fff", MUTED = "#aaaabd";
const DATABASE_URL = "https://gen-video-live-default-rtdb.asia-southeast1.firebasedatabase.app";
const money = value => "$" + Number(value || 0).toFixed(2);
const emptyWallet = () => ({ coins: 0, available: 0, lifetime: 0, pendingUsd: 0, pendingGiftCoins: 0, transactions: [], withdrawals: [] });

function listFromFirebase(value) {
  if (Array.isArray(value)) return value.filter(Boolean);
  if (value && typeof value === "object") return Object.entries(value).map(([id, item]) => item && typeof item === "object" ? { id, ...item } : null).filter(Boolean);
  return [];
}

function normalizeWallet(data) {
  if (!data || typeof data !== "object") return emptyWallet();
  const earnings = data.creatorEarnings && typeof data.creatorEarnings === "object" ? data.creatorEarnings : {};
  return {
    coins: Number(data.coinsBalance ?? data.coins ?? 0) || 0,
    available: Number(earnings.availableUsd ?? data.availableEarnings ?? data.available ?? 0) || 0,
    lifetime: Number(earnings.lifetimeUsd ?? data.lifetimeEarnings ?? data.lifetime ?? 0) || 0,
    pendingGiftCoins: Number(earnings.pendingGiftCoins ?? data.pendingGiftCoins ?? 0) || 0,
    pendingUsd: Number(earnings.pendingUsd ?? data.pendingUsd ?? 0) || 0,
    transactions: listFromFirebase(data.transactions).sort((a,b) => Number(b.createdAt || 0) - Number(a.createdAt || 0)),
    withdrawals: listFromFirebase(data.withdrawals).sort((a,b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))
  };
}

export default function WalletEngineScreen({ user, onBack, onBuyCoins }) {
  const [wallet, setWallet] = useState(emptyWallet);
  const [loading, setLoading] = useState(true);
  const [firebaseError, setFirebaseError] = useState("");
  const [hasWalletRecord, setHasWalletRecord] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("Payoneer");

  const loadWallet = useCallback(async () => {
    if (!user?.id || !user?.token) {
      setFirebaseError("Login session available nahi. Dobara login karke Wallet kholein.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setFirebaseError("");
    try {
      const response = await fetch(`${DATABASE_URL}/wallets/${encodeURIComponent(user.id)}.json?auth=${encodeURIComponent(user.token)}`, {
        method: "GET",
        headers: { "Cache-Control": "no-cache" }
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error || (response.status === 401 || response.status === 403 ? "Firebase rules ne wallet read ko allow nahi kiya. Wallet read rules configure karne honge." : "Firebase wallet load nahi ho saka."));
      setHasWalletRecord(!!data);
      setWallet(normalizeWallet(data));
    } catch (error) {
      setFirebaseError(error?.message || "Firebase se wallet connect nahi ho saka.");
      setWallet(emptyWallet());
    } finally {
      setLoading(false);
    }
  }, [user?.id, user?.token]);

  useEffect(() => { loadWallet(); }, [loadWallet]);

  const SectionRow = ({ icon, title, subtitle, color = MAGENTA, onPress }) => (
    <TouchableOpacity style={s.sectionRow} onPress={onPress} activeOpacity={0.8}>
      <View style={[s.sectionIcon, { backgroundColor: color + "20" }]}><Ionicons name={icon} size={20} color={color} /></View>
      <View style={{ flex: 1 }}><Text style={s.sectionTitle}>{title}</Text><Text style={s.sectionSub}>{subtitle}</Text></View>
      <Ionicons name="chevron-forward" size={19} color={MUTED} />
    </TouchableOpacity>
  );

  if (loading) return <View style={s.root}><ActivityIndicator color={MAGENTA} size="large" /><Text style={s.loadingText}>Firebase wallet load ho raha hai...</Text></View>;

  return (
    <View style={s.root}>
      <View style={s.header}>
        <TouchableOpacity onPress={onBack} style={s.back}><Ionicons name="arrow-back" size={23} color={WHITE}/></TouchableOpacity>
        <View style={{ flex: 1 }}><Text style={s.brand}>GEN VIDEO LIVE</Text><Text style={s.heading}>My Wallet</Text></View>
        <TouchableOpacity onPress={loadWallet} style={s.headerMark}><Ionicons name="refresh" size={21} color={GOLD}/></TouchableOpacity>
      </View>
      <ScrollView removeClippedSubviews={false} contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
        <View style={s.connectionRow}>
          <Ionicons name={firebaseError ? "cloud-offline-outline" : "cloud-done-outline"} size={16} color={firebaseError ? PINK : GREEN}/>
          <Text style={[s.connectionText, firebaseError && {color:PINK}]}>{firebaseError ? "Firebase connection needs setup" : hasWalletRecord ? "Connected to Firebase · Live wallet data" : "Firebase connected · Wallet record not created yet"}</Text>
        </View>
        {!!firebaseError && <View style={s.errorPanel}><Text style={s.errorText}>{firebaseError}</Text><TouchableOpacity onPress={loadWallet}><Text style={s.retryText}>Try again</Text></TouchableOpacity></View>}
        <View style={s.balanceCard}>
          <View style={s.balanceTop}><Text style={s.eyebrow}>TOTAL AVAILABLE EARNINGS</Text><View style={s.liveDot}/></View>
          <Text style={s.balance}>{money(wallet.available)}</Text>
          <View style={s.balanceBottom}>
            <View><Text style={s.miniLabel}>LIFETIME EARNINGS</Text><Text style={s.miniValue}>{money(wallet.lifetime)}</Text></View>
            <View style={s.balanceDivider}/>
            <View><Text style={s.miniLabel}>COINS BALANCE</Text><Text style={s.miniValue}>{Number(wallet.coins || 0).toLocaleString()} Coins</Text></View>
          </View>
        </View>

        <View style={{backgroundColor:CARD,borderRadius:15,padding:14,marginTop:12,borderWidth:1,borderColor:"#49334e"}}>
          <Text style={{color:GOLD,fontSize:10,fontWeight:"900",letterSpacing:1}}>PENDING CREATOR SHARE</Text>
          <Text style={{color:WHITE,fontSize:22,fontWeight:"900",marginTop:5}}>{money(wallet.pendingUsd)}</Text>
          <Text style={{color:MUTED,fontSize:10,marginTop:4,lineHeight:15}}>70% creator share; USD settlement is pending Payoneer/provider approval and admin review.</Text>
          <View style={{height:1,backgroundColor:"#49334e",marginVertical:10}}/>
          <Text style={{color:GOLD,fontSize:10,fontWeight:"900",letterSpacing:1}}>PENDING LIVE GIFT COINS</Text>
          <Text style={{color:WHITE,fontSize:22,fontWeight:"900",marginTop:5}}>{Number(wallet.pendingGiftCoins||0).toLocaleString()} Coins</Text>
          <Text style={{color:MUTED,fontSize:10,marginTop:4,lineHeight:15}}>Received gifts are recorded in coins and the approved USD creator share. Cash-out stays disabled until payout provider approval and settlement.</Text>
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
          <Text style={s.notice}>Firebase wallet read-only mode mein hai. Secure server ledger, withdrawal approval aur provider verification complete hone tak request submit nahi hogi aur koi payment nahi bheji jayegi.</Text>
          <View style={s.formButtons}><TouchableOpacity style={s.cancelBtn} onPress={() => setWithdrawOpen(false)}><Text style={s.cancelText}>Close</Text></TouchableOpacity><TouchableOpacity style={[s.submitBtn,{opacity:0.5}]} disabled><Text style={s.submitText}>Not Enabled Yet</Text></TouchableOpacity></View>
        </View>}

        <Text style={s.sectionHeading}>WALLET SERVICES</Text>
        <View style={s.sectionCard}>
          <SectionRow icon="cash-outline" title="Creator Earnings" subtitle="Firebase se USD earnings read hongi" color={GREEN} onPress={() => Alert.alert("Creator Earnings", "Earnings trusted server ledger se update hongi. App se balance edit nahi ho sakta.")}/>
          <View style={s.separator}/>
          <SectionRow icon="logo-bitcoin" title="Coins Wallet" subtitle="Purchased Coins ka separate balance" color={GOLD} onPress={() => onBuyCoins ? onBuyCoins() : Alert.alert("Coins Wallet", "Coin purchase screen available nahi.")}/>
          <View style={s.separator}/>
          <SectionRow icon="card-outline" title="Payout Accounts" subtitle="Provider approval ke baad connect honge" color="#62c8ff" onPress={() => Alert.alert("Payout Accounts", "Payout account details abhi save nahi ki ja rahi. Secure provider integration ke baad connect honge.")}/>
          <View style={s.separator}/>
          <SectionRow icon="receipt-outline" title="Withdrawal Requests" subtitle={wallet.withdrawals.length + " Firebase request(s)"} color={MAGENTA} onPress={() => setHistoryOpen(true)}/>
        </View>

        {historyOpen && <View style={s.panel}>
          <View style={s.historyHeader}><Text style={s.panelTitle}>Transaction History</Text><TouchableOpacity onPress={() => setHistoryOpen(false)}><Ionicons name="close" size={21} color={MUTED}/></TouchableOpacity></View>
          {wallet.transactions.length === 0 ? <View style={s.empty}><Ionicons name="receipt-outline" size={32} color={MUTED}/><Text style={s.emptyTitle}>No transactions yet</Text><Text style={s.emptySub}>Firebase wallet activity yahan nazar aayegi.</Text></View> : wallet.transactions.map((item,index) => <View key={item.id || String(index)} style={s.transaction}><View style={{flex:1}}><Text style={s.sectionTitle}>{item.type || item.description || "Wallet transaction"}</Text><Text style={s.sectionSub}>{item.createdAt ? new Date(item.createdAt).toLocaleString() : "Date unavailable"} · {item.status || "Recorded"}</Text></View><Text style={[s.txAmount, { color: Number(item.amount ?? item.amountUsd) < 0 ? PINK : GREEN }]}>{Number(item.amount ?? item.amountUsd) < 0 ? "-" : "+"}{money(Math.abs(Number(item.amount ?? item.amountUsd) || 0))}</Text></View>)}
          {wallet.withdrawals.map((item,index) => <View key={item.id || String(index)} style={s.withdrawStatus}><Text style={s.sectionSub}>{item.id || "Withdrawal"} · {item.method || "Payout"}</Text><Text style={s.statusText}>{item.status || "Pending"}</Text></View>)}
        </View>}

        <View style={s.security}><Ionicons name="shield-checkmark-outline" size={18} color={GREEN}/><Text style={s.securityText}>Firebase wallet is read-only in this phase. Only trusted server processes may change balances.</Text></View>
        <View style={{backgroundColor:CARD,borderRadius:14,padding:14,marginTop:14,borderWidth:1,borderColor:"#49334e"}}>
          <Text style={{color:GOLD,fontSize:11,fontWeight:"900"}}>PAYMENTS & PAYOUT SUPPORT</Text>
          <Text style={{color:MUTED,fontSize:11,lineHeight:17,marginTop:5}}>Payment, coins ya payout se mutaliq sawal ke liye Gen Video Live Payments team ko email karein.</Text>
          <TouchableOpacity onPress={()=>Linking.openURL("mailto:payments@genvideolive.online?subject=Gen%20Video%20Live%20Payments").catch(()=>Alert.alert("Payments Support","Email app open nahi ho saki."))} style={{marginTop:10,padding:12,backgroundColor:CARD2,borderRadius:10,flexDirection:"row",alignItems:"center"}}>
            <Ionicons name="mail-outline" size={19} color={MAGENTA}/>
            <Text style={{color:MAGENTA,fontSize:12,fontWeight:"900",marginLeft:9,flex:1}}>payments@genvideolive.online</Text>
            <Ionicons name="chevron-forward" size={17} color={MUTED}/>
          </TouchableOpacity>
        </View>
                <Text style={s.footer}>Wallet Firebase connection · Real-money transactions are disabled.</Text>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  root:{flex:1,backgroundColor:BG}, header:{height:76,paddingHorizontal:17,flexDirection:"row",alignItems:"center",gap:12,borderBottomWidth:1,borderBottomColor:"#29293a"},
  back:{width:38,height:38,borderRadius:19,backgroundColor:CARD2,alignItems:"center",justifyContent:"center"},brand:{color:MAGENTA,fontSize:9,fontWeight:"900",letterSpacing:1.4},heading:{color:WHITE,fontSize:22,fontWeight:"900",marginTop:2},headerMark:{width:40,height:40,borderRadius:14,backgroundColor:"#e7b94b18",alignItems:"center",justifyContent:"center"},loadingText:{color:MUTED,fontSize:12,marginTop:12,textAlign:"center"},
  content:{padding:16,paddingBottom:40},connectionRow:{flexDirection:"row",alignItems:"center",gap:7,marginBottom:12},connectionText:{color:GREEN,fontSize:10,fontWeight:"800",flex:1},errorPanel:{backgroundColor:"#4b1c2b",borderRadius:12,padding:12,marginBottom:12},errorText:{color:WHITE,fontSize:11,lineHeight:17},retryText:{color:"#ffd1dc",fontSize:11,fontWeight:"900",marginTop:8},
  balanceCard:{backgroundColor:CARD,borderRadius:22,padding:19,borderWidth:1,borderColor:"#3b3047"},balanceTop:{flexDirection:"row",alignItems:"center",justifyContent:"space-between"},eyebrow:{color:MUTED,fontSize:10,fontWeight:"800",letterSpacing:1},liveDot:{width:8,height:8,borderRadius:4,backgroundColor:GREEN},balance:{color:WHITE,fontSize:37,fontWeight:"900",marginTop:9},balanceBottom:{flexDirection:"row",alignItems:"center",marginTop:20,paddingTop:15,borderTopWidth:1,borderTopColor:"#373347"},miniLabel:{color:MUTED,fontSize:9,fontWeight:"800",letterSpacing:.5},miniValue:{color:WHITE,fontSize:15,fontWeight:"800",marginTop:5},balanceDivider:{width:1,height:34,backgroundColor:"#454052",marginHorizontal:22},
  actionRow:{flexDirection:"row",gap:10,marginTop:14},withdrawButton:{flex:1,backgroundColor:PINK,borderRadius:14,minHeight:50,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8},historyButton:{flex:1,backgroundColor:CARD2,borderRadius:14,minHeight:50,flexDirection:"row",alignItems:"center",justifyContent:"center",gap:8},withdrawText:{color:WHITE,fontWeight:"900",fontSize:14},
  sectionHeading:{color:MUTED,fontSize:10,fontWeight:"900",letterSpacing:1.2,marginTop:24,marginBottom:10},sectionCard:{backgroundColor:CARD,borderRadius:17,paddingHorizontal:13},sectionRow:{minHeight:70,flexDirection:"row",alignItems:"center",gap:12},sectionIcon:{width:40,height:40,borderRadius:13,alignItems:"center",justifyContent:"center"},sectionTitle:{color:WHITE,fontSize:14,fontWeight:"800"},sectionSub:{color:MUTED,fontSize:11,marginTop:4},separator:{height:1,backgroundColor:"#303044",marginLeft:52},
  panel:{backgroundColor:CARD,borderRadius:17,padding:15,marginTop:15,borderWidth:1,borderColor:"#393449"},panelTitle:{color:WHITE,fontSize:17,fontWeight:"900",marginBottom:14},fieldLabel:{color:MUTED,fontSize:9,fontWeight:"900",letterSpacing:1,marginTop:11,marginBottom:7},input:{backgroundColor:"#12121e",borderRadius:11,borderWidth:1,borderColor:"#38364b",paddingHorizontal:13,paddingVertical:12,color:WHITE,fontSize:14},methodRow:{flexDirection:"row",gap:8},methodChip:{borderWidth:1,borderColor:"#4a4357",borderRadius:10,paddingHorizontal:17,paddingVertical:9},methodActive:{backgroundColor:"#4b2449",borderColor:MAGENTA},methodText:{color:MUTED,fontSize:12,fontWeight:"800"},notice:{color:"#e7b94b",fontSize:10,lineHeight:16,marginTop:12},formButtons:{flexDirection:"row",gap:9,marginTop:15},cancelBtn:{flex:1,borderRadius:10,backgroundColor:CARD2,alignItems:"center",justifyContent:"center",paddingVertical:12},cancelText:{color:WHITE,fontWeight:"800"},submitBtn:{flex:1,borderRadius:10,backgroundColor:PINK,alignItems:"center",justifyContent:"center",paddingVertical:12},submitText:{color:WHITE,fontWeight:"900"},
  historyHeader:{flexDirection:"row",justifyContent:"space-between",alignItems:"center"},empty:{alignItems:"center",paddingVertical:22},emptyTitle:{color:WHITE,fontSize:13,fontWeight:"800",marginTop:8},emptySub:{color:MUTED,fontSize:11,marginTop:4},transaction:{flexDirection:"row",alignItems:"center",paddingVertical:12,borderBottomWidth:1,borderBottomColor:"#333044"},txAmount:{fontSize:14,fontWeight:"900"},withdrawStatus:{flexDirection:"row",justifyContent:"space-between",paddingVertical:9},statusText:{color:GOLD,fontSize:10,fontWeight:"900"},security:{flexDirection:"row",alignItems:"center",gap:8,marginTop:18,padding:12,backgroundColor:"#38d99612",borderRadius:12},securityText:{color:"#b8c6c1",fontSize:10,flex:1},footer:{color:"#77778a",fontSize:10,textAlign:"center",marginTop:15}
});
