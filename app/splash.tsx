import React, { useEffect } from 'react';
import { View, Image, StyleSheet, ActivityIndicator, Text } from 'react-native';
import { useRouter } from 'expo-router';

export default function SplashScreen() {
  const router = useRouter();
  useEffect(()=>{
    const t = setTimeout(()=>{
      router.replace('/inicio');
    }, 1800);
    return ()=> clearTimeout(t);
  },[router]);

  return (
    <View style={styles.container}>
      <Image source={require('../assets/images/geoplan.png')} style={styles.logo} resizeMode="contain" />
      <ActivityIndicator color="#2f6e4f" style={{ marginTop: 24 }} />
      <Text style={styles.tag}>geoplanta</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container:{ flex:1, backgroundColor:'#ffffff', alignItems:'center', justifyContent:'center' },
  logo:{ width:220, height:220 },
  tag:{ marginTop:12, fontSize:16, fontWeight:'600', letterSpacing:1, color:'#2f6e4f' }
});
