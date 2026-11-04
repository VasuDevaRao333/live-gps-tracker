import React, { useEffect, useState } from 'react';
import { Alert, AppState, Platform, SafeAreaView, ScrollView, StyleSheet, Text, View, Pressable } from 'react-native';
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import * as Battery from 'expo-battery';
import { StatusBar } from 'expo-status-bar';

const API_URL = (process.env.EXPO_PUBLIC_API_URL || '').replace(/\/$/, '');
const DEVICE_TOKEN = process.env.EXPO_PUBLIC_DEVICE_TOKEN || '';
const TASK_NAME = 'LIVE_GPS_BACKGROUND_TASK';

async function sendLocation(location) {
  if (!API_URL || !DEVICE_TOKEN) throw new Error('Set EXPO_PUBLIC_API_URL and EXPO_PUBLIC_DEVICE_TOKEN in android-app/.env, then rebuild.');
  let battery = null;
  try { battery = Math.round((await Battery.getBatteryLevelAsync()) * 100); } catch {}
  const c = location.coords;
  const response = await fetch(`${API_URL}/api/location`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Device-Token': DEVICE_TOKEN },
    body: JSON.stringify({
      latitude: c.latitude, longitude: c.longitude, accuracy: c.accuracy,
      speed: c.speed, heading: c.heading, battery, timestamp: location.timestamp ? new Date(location.timestamp).toISOString() : new Date().toISOString()
    })
  });
  if (!response.ok) throw new Error(`Server returned ${response.status}`);
}

TaskManager.defineTask(TASK_NAME, async ({ data, error }) => {
  if (error) { console.warn('Background location task:', error.message); return; }
  const locations = data?.locations || [];
  for (const location of locations) {
    try { await sendLocation(location); } catch (e) { console.warn('Location upload failed:', e.message); }
  }
});

export default function App() {
  const [tracking, setTracking] = useState(false);
  const [status, setStatus] = useState('Ready');
  const [last, setLast] = useState(null);
  const [busy, setBusy] = useState(false);
  const [appState, setAppState] = useState(AppState.currentState);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const started = await Location.hasStartedLocationUpdatesAsync(TASK_NAME);
        if (alive) { setTracking(started); setStatus(started ? 'Background tracking active' : 'Ready'); }
      } catch {}
    })();
    const sub = AppState.addEventListener('change', setAppState);
    return () => { alive = false; sub.remove(); };
  }, []);

  async function startTracking() {
    if (busy) return;
    setBusy(true); setStatus('Requesting permissions…');
    try {
      if (!API_URL || !DEVICE_TOKEN) throw new Error('Configure the backend URL and device token in the .env file before building.');
      let fg = await Location.requestForegroundPermissionsAsync();
      if (fg.status !== 'granted') throw new Error('Foreground location permission is required.');
      let bg = await Location.requestBackgroundPermissionsAsync();
      if (bg.status !== 'granted') throw new Error('Background location permission is required. Choose “Allow all the time” in Android settings.');
      const available = await Location.hasServicesEnabledAsync();
      if (!available) throw new Error('Turn on Android Location services.');
      const already = await Location.hasStartedLocationUpdatesAsync(TASK_NAME);
      if (!already) {
        await Location.startLocationUpdatesAsync(TASK_NAME, {
          accuracy: Location.Accuracy.Balanced,
          timeInterval: 10000,
          distanceInterval: 10,
          deferredUpdatesInterval: 10000,
          pausesUpdatesAutomatically: false,
          foregroundService: {
            notificationTitle: 'Live GPS tracking is active',
            notificationBody: 'Your location is being shared with your private dashboard.',
            notificationColor: '#20b889'
          },
          showsBackgroundLocationIndicator: true
        });
      }
      setTracking(true); setStatus('Tracking enabled');
      // Send an immediate sample as well as background task updates.
      const current = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      setLast(current);
      await sendLocation(current);
      setStatus('Live location sent');
    } catch (e) {
      setStatus('Could not start');
      Alert.alert('Tracking not started', e.message || 'Check permissions and server settings.');
    } finally { setBusy(false); }
  }

  async function stopTracking() {
    setBusy(true);
    try {
      const started = await Location.hasStartedLocationUpdatesAsync(TASK_NAME);
      if (started) await Location.stopLocationUpdatesAsync(TASK_NAME);
      setTracking(false); setStatus('Tracking stopped');
    } catch (e) { Alert.alert('Error', e.message); }
    finally { setBusy(false); }
  }

  async function sendTestLocation() {
    setBusy(true);
    try {
      const fg = await Location.requestForegroundPermissionsAsync();
      if (fg.status !== 'granted') throw new Error('Location permission denied.');
      const current = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      setLast(current); await sendLocation(current); setStatus('Test location sent');
      Alert.alert('Success', 'A GPS update was sent to your dashboard.');
    } catch (e) { Alert.alert('Could not send location', e.message); }
    finally { setBusy(false); }
  }

  return <SafeAreaView style={styles.safe}>
    <StatusBar style="light" />
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.header}><Text style={styles.logo}>⌖</Text><Text style={styles.kicker}>PRIVATE LOCATION SENDER</Text><Text style={styles.title}>Live GPS Tracker</Text><Text style={styles.sub}>Send this phone’s location to your password-protected map.</Text></View>
      <View style={styles.statusCard}><View style={styles.statusTop}><Text style={styles.label}>TRACKING STATUS</Text><View style={[styles.dot,{backgroundColor:tracking?'#36d6a2':'#8292a8'}]} /></View><Text style={styles.status}>{status}</Text><Text style={styles.muted}>{tracking ? 'Location updates run in the background while enabled.' : 'Tracking is off. Start it when you are ready to share.'}</Text></View>
      <Pressable disabled={busy || tracking} onPress={startTracking} style={[styles.primary,(busy||tracking)&&styles.disabled]}><Text style={styles.primaryText}>{busy?'PLEASE WAIT':tracking?'TRACKING ACTIVE':'START LIVE TRACKING'}</Text></Pressable>
      <Pressable disabled={busy || !tracking} onPress={stopTracking} style={[styles.stop,(busy||!tracking)&&styles.disabled]}><Text style={styles.stopText}>STOP TRACKING</Text></Pressable>
      <Pressable disabled={busy} onPress={sendTestLocation} style={styles.test}><Text style={styles.testText}>SEND TEST LOCATION</Text></Pressable>
      <View style={styles.info}><Text style={styles.label}>LATEST GPS SAMPLE</Text><Text style={styles.coordinate}>Lat: {last ? last.coords.latitude.toFixed(6) : '—'}</Text><Text style={styles.coordinate}>Lon: {last ? last.coords.longitude.toFixed(6) : '—'}</Text><Text style={styles.muted}>Accuracy: {last?.coords.accuracy ? `±${Math.round(last.coords.accuracy)} m` : '—'}</Text></View>
      <Text style={styles.foot}>Android app state: {appState} · {Platform.OS}</Text>
      <Text style={styles.warning}>Background GPS can use battery. Android may delay updates due to battery optimization, network coverage or manufacturer restrictions. A persistent notification is shown while tracking.</Text>
    </ScrollView>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe:{flex:1,backgroundColor:'#08111f'},container:{padding:22,paddingTop:34,paddingBottom:40},
  header:{marginBottom:28},logo:{fontSize:42,color:'#43d9a9'},kicker:{fontSize:10,letterSpacing:2,color:'#8ba3bd',fontWeight:'700',marginTop:10},title:{fontSize:30,fontWeight:'800',color:'#f1f6ff',marginTop:7},sub:{fontSize:14,color:'#9aacc2',lineHeight:21,marginTop:8},
  statusCard:{backgroundColor:'#122238',borderColor:'#263b55',borderWidth:1,borderRadius:18,padding:18,marginBottom:18},statusTop:{flexDirection:'row',justifyContent:'space-between',alignItems:'center'},label:{fontSize:10,letterSpacing:1.4,color:'#8ea4be',fontWeight:'700'},dot:{width:10,height:10,borderRadius:8},status:{fontSize:19,color:'#f2f7ff',fontWeight:'700',marginTop:12},muted:{fontSize:12,color:'#91a5bd',lineHeight:18,marginTop:7},
  primary:{backgroundColor:'#39d5a3',padding:17,borderRadius:13,alignItems:'center',marginTop:5},primaryText:{fontSize:13,fontWeight:'900',letterSpacing:.7,color:'#06271e'},
  stop:{backgroundColor:'#3a202c',padding:16,borderRadius:13,alignItems:'center',marginTop:12,borderWidth:1,borderColor:'#633444'},stopText:{color:'#ff9aaa',fontWeight:'800',fontSize:12},
  test:{padding:15,alignItems:'center',marginTop:8},testText:{color:'#9fc4ff',fontWeight:'700',fontSize:12},disabled:{opacity:.45},
  info:{backgroundColor:'#101d30',borderRadius:16,padding:18,marginTop:20,borderWidth:1,borderColor:'#24384f'},coordinate:{fontSize:14,color:'#edf4ff',marginTop:10,fontVariant:['tabular-nums']},
  foot:{color:'#7188a2',fontSize:10,marginTop:20},warning:{color:'#8298b1',fontSize:11,lineHeight:17,marginTop:12}
});
