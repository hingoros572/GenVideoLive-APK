import React,{useCallback,useEffect,useState} from "react";
import {View,Text,ScrollView,TouchableOpacity,ActivityIndicator,Alert,Platform,Linking} from "react-native";
import {useIAP,finishTransaction,ErrorCode} from "expo-iap";

const BG="#10101a",CARD="#1c1c2b",CARD2="#25253a",PINK="#ff315f",MAGENTA="#ff4fc8",GOLD="#e7b94b",GREEN="#38d996",WHITE="#ffffff",MUTED="#a7a4b8";
const PRODUCTS=[
  {id:"coins_100",coins:100,priceUsd:1.5,label:"Starter"},
  {id:"coins_500",coins:500,priceUsd:7.5,label:"Popular"},
  {id:"coins_1000",coins:1000,priceUsd:15,label:"Value"},
  {id:"coins_5000",coins:5000,priceUsd:75,label:"Creator"},
  {id:"coins_10000",coins:10000,priceUsd:150,label:"Premium"}
];
const VERIFY_URL="https://asia-southeast1-gen-video-live.cloudfunctions.net/verifyGooglePlayPurchase";
const DATABASE_URL="https://gen-video-live-default-rtdb.asia-southeast1.firebasedatabase.app";

export default function BuyCoinsScreen({user,onBack}){
  const [notice,setNotice]=useState("");
  const [busyProduct,setBusyProduct]=useState("");
  const [coinsBalance,setCoinsBalance]=useState(null);
  const [loadingProducts,setLoadingProducts]=useState(false);

  useEffect(()=>{
    let active=true;
    if(!user?.id||!user?.token)return()=>{active=false;};
    fetch(DATABASE_URL+"/wallets/"+encodeURIComponent(user.id)+".json?auth="+encodeURIComponent(user.token),{headers:{"Cache-Control":"no-cache"}})
      .then(async response=>{const data=await response.json().catch(()=>null);if(!response.ok)throw new Error("Wallet balance unavailable.");if(active)setCoinsBalance(Math.max(0,Number(data?.coinsBalance)||0));})
      .catch(()=>{if(active)setCoinsBalance(0);});
    return()=>{active=false;};
  },[user?.id,user?.token]);

  const handlePurchaseSuccess=useCallback(async purchase=>{
    const productId=String(purchase?.productId||"");
    setBusyProduct(productId);
    setNotice("Google Play purchase verify ho rahi hai...");
    let verifiedData=null;
    try{
      if(Platform.OS!=="android")throw new Error("Filhal Google Play coin purchase sirf Android par available hai.");
      if(!user?.token)throw new Error("Purchase verify karne ke liye login zaroori hai.");
      if(!purchase?.purchaseToken)throw new Error("Google Play purchase token nahi mila.");
      const response=await fetch(VERIFY_URL,{
        method:"POST",
        headers:{"Authorization":"Bearer "+user.token,"Content-Type":"application/json"},
        body:JSON.stringify({productId,purchaseToken:purchase.purchaseToken})
      });
      const data=await response.json().catch(()=>({}));
      if(!response.ok||data.success!==true)throw new Error(data.error||"Purchase verify nahi hui.");
      verifiedData=data;
      setCoinsBalance(Number(data.coinsBalance)||0);
    }catch(error){
      setNotice(error?.message||"Purchase verification pending hai. Dobara payment na karein; app khol kar retry karein.");
      Alert.alert("Purchase verification",error?.message||"Purchase verify nahi ho saki. Payment dobara na karein.");
      setBusyProduct("");
      return;
    }
    try{
      await finishTransaction({purchase,isConsumable:true});
      const added=Number(verifiedData.coinsAdded||0);
      setNotice(verifiedData.duplicate?"Yeh purchase pehle hi credit ho chuki thi. Balance refresh kar diya.":added.toLocaleString()+" coins wallet mein add ho gaye.");
      Alert.alert("Coins added",verifiedData.duplicate?"Purchase pehle hi credit ho chuki thi. Balance refresh kar diya.":added.toLocaleString()+" coins aapke wallet mein add ho gaye.");
    }catch(_){
      setNotice("Coins wallet mein credit ho gaye hain, lekin Google Play transaction finalize pending hai. Dobara payment na karein; app reopen karke retry karein.");
      Alert.alert("Coins credited","Coins wallet mein add ho gaye. Play Store confirmation pending hai; dobara payment na karein.");
    }finally{setBusyProduct("");}
  },[user?.token]);

  const {connected,products,fetchProducts,requestPurchase}=useIAP({
    onPurchaseSuccess:purchase=>{void handlePurchaseSuccess(purchase);},
    onPurchaseError:error=>{
      if(error?.code===ErrorCode.UserCancelled){setBusyProduct("");return;}
      if(error?.code===ErrorCode.PurchaseInProgress)return;
      setBusyProduct("");
      setNotice(error?.message||"Google Play purchase start nahi ho saki.");
    }
  });

  useEffect(()=>{
    let active=true;
    if(!connected)return;
    setLoadingProducts(true);
    fetchProducts({skus:PRODUCTS.map(item=>item.id),type:"in-app"})
      .catch(error=>{if(active)setNotice(error?.message||"Google Play products load nahi huin.");})
      .finally(()=>{if(active)setLoadingProducts(false);});
    return()=>{active=false;};
  },[connected,fetchProducts]);

  const storeProducts=Array.isArray(products)?products:[];
  const productById=Object.fromEntries(storeProducts.map(item=>[item.id,item]));
  const startPurchase=async product=>{
    if(!connected)return setNotice("Google Play Billing se connection nahi hua.");
    if(!user?.token)return Alert.alert("Login required","Coins khareedne ke liye pehle login karein.");
    if(!productById[product.id])return Alert.alert("Product not ready","Yeh coin package abhi Google Play Console mein create/activate nahi hua.");
    setBusyProduct(product.id);
    try{await requestPurchase({request:{google:{skus:[product.id]}},type:"in-app"});}
    catch(error){setBusyProduct("");setNotice(error?.message||"Purchase request start nahi ho saki.");}
  };

  return <View style={{flex:1,backgroundColor:BG}}>
    <View style={{height:70,paddingHorizontal:16,flexDirection:"row",alignItems:"center",gap:12,borderBottomWidth:1,borderBottomColor:"#29293a"}}>
      <TouchableOpacity onPress={onBack} style={{width:40,height:40,borderRadius:20,backgroundColor:CARD2,alignItems:"center",justifyContent:"center"}}><Text style={{color:WHITE,fontSize:24}}>‹</Text></TouchableOpacity>
      <View style={{flex:1}}><Text style={{color:MAGENTA,fontSize:9,fontWeight:"900",letterSpacing:1.4}}>GEN VIDEO LIVE</Text><Text style={{color:WHITE,fontSize:21,fontWeight:"900"}}>Buy Coins</Text></View>
      <Text style={{fontSize:25}}>🪙</Text>
    </View>
    <ScrollView contentContainerStyle={{padding:16,paddingBottom:36}}>
      <View style={{backgroundColor:CARD,borderRadius:18,padding:16,borderWidth:1,borderColor:"#49364d"}}>
        <Text style={{color:GOLD,fontSize:10,fontWeight:"900",letterSpacing:1}}>YOUR COIN BALANCE</Text>
        <Text style={{color:WHITE,fontSize:29,fontWeight:"900",marginTop:6}}>{coinsBalance===null?"—":coinsBalance.toLocaleString("en-US")}</Text>
        <Text style={{color:MUTED,fontSize:11,marginTop:5}}>Coins sirf verified Google Play purchase ke baad add honge.</Text>
      </View>
      <Text style={{color:WHITE,fontSize:15,fontWeight:"900",marginTop:22,marginBottom:10}}>Choose a coin package</Text>
      {!connected?<View style={{padding:18,backgroundColor:CARD,borderRadius:14,alignItems:"center"}}><ActivityIndicator color={MAGENTA}/><Text style={{color:MUTED,fontSize:11,marginTop:9}}>Google Play Billing connect ho raha hai...</Text></View>:null}
      {loadingProducts?<ActivityIndicator color={MAGENTA} style={{marginTop:12}}/>:null}
      {PRODUCTS.map(item=>{
        const product=productById[item.id];
        const busy=busyProduct===item.id;
        return <View key={item.id} style={{backgroundColor:CARD,borderRadius:15,padding:14,marginBottom:10,borderWidth:1,borderColor:product?"#49364d":"#303044",flexDirection:"row",alignItems:"center",gap:12}}>
          <View style={{width:48,height:48,borderRadius:14,backgroundColor:"#e7b94b18",alignItems:"center",justifyContent:"center"}}><Text style={{fontSize:25}}>🪙</Text></View>
          <View style={{flex:1}}>
            <Text style={{color:WHITE,fontSize:15,fontWeight:"900"}}>{item.coins.toLocaleString("en-US")} Coins</Text>
            <Text style={{color:MUTED,fontSize:10,marginTop:3}}>{item.label} · Base ${item.priceUsd.toFixed(2)} USD</Text>
            <Text style={{color:GREEN,fontSize:13,fontWeight:"900",marginTop:4}}>{product?.displayPrice||"Not available yet"}</Text>
          </View>
          <TouchableOpacity disabled={!connected||!product||!!busyProduct} onPress={()=>startPurchase(item)} style={{backgroundColor:product?PINK:"#424052",borderRadius:11,paddingHorizontal:13,paddingVertical:11,opacity:(!connected||!product||!!busyProduct)?0.6:1}}>
            {busy?<ActivityIndicator color={WHITE}/>:<Text style={{color:WHITE,fontSize:11,fontWeight:"900"}}>BUY</Text>}
          </TouchableOpacity>
        </View>;
      })}
      {!!notice&&<View style={{backgroundColor:CARD2,borderRadius:12,padding:12,marginTop:8}}><Text style={{color:WHITE,fontSize:11,lineHeight:17}}>{notice}</Text></View>}
      <View style={{backgroundColor:CARD2,borderRadius:12,padding:13,marginTop:14}}>
        <Text style={{color:GOLD,fontSize:11,fontWeight:"900"}}>PAYMENT CURRENCY</Text>
        <Text style={{color:MUTED,fontSize:11,lineHeight:17,marginTop:5}}>Google Play aapke Play Store country/account ke mutabiq checkout currency aur available debit-card/payment methods dikhata hai. App manually PKR ko USD ya USD ko PKR mein force nahi kar sakti.</Text>
      </View>
      <View style={{backgroundColor:CARD,borderRadius:13,padding:13,marginTop:14,borderWidth:1,borderColor:"#49334e"}}>
        <Text style={{color:GOLD,fontSize:11,fontWeight:"900"}}>PAYMENT SUPPORT</Text>
        <Text style={{color:MUTED,fontSize:11,lineHeight:17,marginTop:5}}>Google Play payment, coin purchase ya billing issue ke liye hamari Payments team se rabta karein.</Text>
        <TouchableOpacity onPress={()=>Linking.openURL("mailto:payments@genvideolive.online?subject=Gen%20Video%20Live%20Payment%20Help").catch(()=>Alert.alert("Payment Support","Email app open nahi ho saki."))} style={{marginTop:10,padding:11,backgroundColor:CARD2,borderRadius:10,flexDirection:"row",alignItems:"center"}}>
          <Text style={{fontSize:18}}>📧</Text>
          <Text style={{color:MAGENTA,fontSize:12,fontWeight:"900",marginLeft:9,flex:1}}>payments@genvideolive.online</Text>
          <Text style={{color:MUTED}}>›</Text>
        </TouchableOpacity>
      </View>
            <Text style={{color:MUTED,fontSize:10,lineHeight:16,marginTop:14}}>Agar package list na aaye to product IDs Google Play Console mein create aur Active karna zaroori hai. Real purchase test internal testing track se hoga.</Text>
    </ScrollView>
  </View>;
}
