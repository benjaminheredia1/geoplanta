import { Session } from '@supabase/supabase-js';
import { Buffer } from 'buffer';
import Constants from 'expo-constants';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
	ActivityIndicator,
	Alert,
	Animated,
	Dimensions,
	Easing,
	FlatList,
	GestureResponderEvent,
	PanResponder, PanResponderGestureState,
	Platform,
	StyleSheet,
	Text,
	TextInput,
	TouchableOpacity,
	View,
} from 'react-native';
import { supabase } from '../ib/supabase';

// Audio playback
let Audio: any = null;
try { Audio = require('expo-av').Audio; } catch {}
// Polyfill global Buffer si no existe (algunas plataformas web RN)
// @ts-ignore
if (typeof global !== 'undefined' && !(global as any).Buffer) {
	// @ts-ignore
	(global as any).Buffer = Buffer;
}

// Utilidad para Base64 seguro (Basic Auth y conversiones rápidas)
function toBase64(str: string) {
	try {
		// @ts-ignore
		if (typeof btoa === 'function') return btoa(str);
	} catch {}
	try { return Buffer.from(str, 'utf-8').toString('base64'); } catch { return str; }
}

// NOTA: Necesitas instalar react-native-maps antes de que esto funcione.
// Ejecuta:  npm install react-native-maps  (o  npx expo install react-native-maps )
// Para usar Google Maps y Heatmap en Android/iOS agrega API keys en app.json.
// Heatmap no está soportado en web.
// Este archivo es autónomo según tu petición (no se crean otros archivos).

// Importación con require para evitar crash si aún no está instalada la dependencia mientras editas.
let MapView: any = View;
let Heatmap: any = View;
try {
	 
	const maps = require('react-native-maps');
	MapView = maps.default || maps.MapView;
	Heatmap = maps.Heatmap;
} catch (e) {
	// Fallback visual - mostramos un aviso.
}

/**
 * SCRIPT SQL PROPUESTO (ejecutar en tu proyecto Supabase):
 * -------------------------------------------------------
 * create table public.geoevents (
 *   id uuid primary key default gen_random_uuid(),
 *   user_id uuid references auth.users(id) on delete cascade not null,
 *   title text not null,
 *   lat double precision not null,
 *   lng double precision not null,
 *   weight smallint not null check (weight between 1 and 10),
 *   created_at timestamptz not null default now(),
 *   updated_at timestamptz not null default now()
 * );
 *
 * create index geoevents_user_idx on public.geoevents(user_id);
 * create index geoevents_coord_idx on public.geoevents using gist (ll_to_earth(lat, lng)); -- opcional si habilitas earthdistance
 *
 * -- RLS
 * alter table public.geoevents enable row level security;
 * create policy "users can read own" on public.geoevents for select using (auth.uid() = user_id);
 * create policy "users insert own" on public.geoevents for insert with check (auth.uid() = user_id);
 * create policy "users update own" on public.geoevents for update using (auth.uid() = user_id);
 * create policy "users delete own" on public.geoevents for delete using (auth.uid() = user_id);
 */

type GeoEvent = {
	id: string; // uuid from supabase
	userId: string; // owner
	lat: number;
	lng: number;
	weight: number; // 1..10
	title: string;
	createdAt: number; // epoch ms (client side mapping of created_at)
	// Campos opcionales para simulación
	simulated?: boolean;
	category?: 'fire' | 'logging' | 'co2';
	updating?: boolean; // UI flag
};

// Arranque vacío; se pobla desde Supabase.
const INITIAL_EVENTS: GeoEvent[] = [];

const palette = {
	vistaBlue: '#88d8b0',
	energyYellow: '#f6d55a',
	bittersweet: '#ff6e61',
	selectiveYellow: '#fab700',
	cabaret: '#d83b68',
	bg: '#f4faf7',
	textDark: '#234636',
};

// Configuración n8n (lee de múltiples fuentes + variables públicas Expo)
const extraCandidates: any[] = [
	(Constants as any).expoConfig?.extra,
	(Constants as any).manifest?.extra,
	(Constants as any).manifest2?.extra,
	(global as any).__expo?.constants?.manifest?.extra,
].filter(Boolean);
const mergedExtra = Object.assign({}, ...extraCandidates);

// También soportar variables de entorno Expo (prefijo EXPO_PUBLIC_)
// Define en tu entorno: EXPO_PUBLIC_N8N_BASE_URL, EXPO_PUBLIC_N8N_WEBHOOK_PATH, EXPO_PUBLIC_N8N_JWT
// Cuando uses 'expo start', Expo inyecta estas en babel a través de process.env
// @ts-ignore
const env = (typeof process !== 'undefined' ? process.env : {}) as Record<string, string | undefined>;

function sanitizeBaseUrl(url?: string) {
	if (!url) return undefined;
	let u = url.trim();
	if (!/^https?:\/\//i.test(u)) {
		// Asumir https por defecto
		u = 'https://' + u.replace(/^\/*/, '');
	}
	// remover trailing slash
	return u.replace(/\/$/, '');
}

let N8N_BASE_URL: string | undefined = sanitizeBaseUrl(
  mergedExtra.n8nBaseUrl || mergedExtra.N8N_BASE_URL || env.EXPO_PUBLIC_N8N_BASE_URL
);
const N8N_WEBHOOK_PATH: string = (
  mergedExtra.n8nWebhookPath || mergedExtra.N8N_WEBHOOK_PATH || env.EXPO_PUBLIC_N8N_WEBHOOK_PATH || '/webhook/fccbef54-c068-4a9b-8a56-b2492910b8d1'
).trim();

// Modos de autenticación soportados: none | jwt | apiKey | basic
const N8N_AUTH_MODE: string = (mergedExtra.n8nAuthMode || env.EXPO_PUBLIC_N8N_AUTH_MODE || 'jwt').toLowerCase();
// JWT específico (evitar reusar otros JWT de la app)
const N8N_JWT: string | undefined = mergedExtra.n8nJwtToken || mergedExtra.n8nJwt || env.EXPO_PUBLIC_N8N_JWT;
// API Key
const N8N_API_KEY: string | undefined = mergedExtra.n8nApiKey || env.EXPO_PUBLIC_N8N_API_KEY;
const N8N_API_KEY_HEADER: string = mergedExtra.n8nApiKeyHeader || env.EXPO_PUBLIC_N8N_API_KEY_HEADER || 'X-N8N-API-KEY';
// Basic Auth
const N8N_BASIC_USER: string | undefined = mergedExtra.n8nBasicUser || env.EXPO_PUBLIC_N8N_BASIC_USER;
const N8N_BASIC_PASS: string | undefined = mergedExtra.n8nBasicPass || env.EXPO_PUBLIC_N8N_BASIC_PASS;

// ElevenLabs config
const ELEVEN_API_KEY: string | undefined = mergedExtra.elevenApiKey || env.EXPO_PUBLIC_ELEVEN_API_KEY;
const ELEVEN_VOICE_ID: string | undefined = mergedExtra.elevenVoiceId || env.EXPO_PUBLIC_ELEVEN_VOICE_ID;
const ELEVEN_MODEL_ID: string | undefined = mergedExtra.elevenModelId || env.EXPO_PUBLIC_ELEVEN_MODEL_ID || 'eleven_turbo_v2';

if (N8N_BASE_URL && /TU_DOMINIO_O_IP_DE_N8N/i.test(N8N_BASE_URL)) {
	console.warn('[n8n] n8nBaseUrl aún es el placeholder, cámbialo por tu dominio real.');
	N8N_BASE_URL = undefined; // forzar fallback para que el usuario vea el aviso dentro del chat
}

// Log de configuración para debug
console.log('[n8n CONFIG]', {
	base: N8N_BASE_URL,
	path: N8N_WEBHOOK_PATH,
	mode: N8N_AUTH_MODE,
	fullUrl: N8N_BASE_URL ? `${N8N_BASE_URL}${N8N_WEBHOOK_PATH}` : 'N/A'
});

const { width, height } = Dimensions.get('window');

export default function InicioMapaScreen() {
	const [events, setEvents] = useState<GeoEvent[]>(INITIAL_EVENTS);
	const [draft, setDraft] = useState<Partial<GeoEvent> | null>(null);
	const [showPanel, setShowPanel] = useState(false);
	const [filterMinWeight, setFilterMinWeight] = useState(1);
	const panelAnim = useRef(new Animated.Value(0)).current;
	const [session, setSession] = useState<Session | null>(null);
	const [loadingInitial, setLoadingInitial] = useState(true);
	const [persisting, setPersisting] = useState(false);
	const [editingEventId, setEditingEventId] = useState<string | null>(null);

	// --- Simulación de eventos falsos ---
	const [simulationActive, setSimulationActive] = useState(false);
	const [simulatedEvents, setSimulatedEvents] = useState<GeoEvent[]>([]);
	const [simulationCount, setSimulationCount] = useState(10); // eventos por categoría
	const [autoStream, setAutoStream] = useState(false); // regeneración periódica
	const [activeCategories, setActiveCategories] = useState<Set<GeoEvent['category']>>(new Set(['fire','logging','co2']));

	// Configuración de categorías simuladas
	const SIM_CATEGORIES: { key: GeoEvent['category']; emoji: string; label: string; weightRange: [number, number]; spreadKm: number }[] = [
		{ key: 'fire',    emoji: '🔥', label: 'Quema',               weightRange: [6,10], spreadKm: 3 },
		{ key: 'logging', emoji: '🪓', label: 'Tala',                weightRange: [3,7],  spreadKm: 5 },
		{ key: 'co2',     emoji: '🟣', label: 'CO₂ ↑ (emisiones)',   weightRange: [4,9],  spreadKm: 8 },
	];

	// Conversión aproximada km -> grados (lat). Para lon corregimos con cos(lat)
	function kmToDeg(km: number, latRef = 0) {
		const degLat = km / 111; // 1° lat ~111km
		const degLng = km / (111 * Math.max(0.2, Math.cos(latRef * Math.PI / 180)));
		return { dLat: degLat, dLng: degLng };
	}

	function randomBetween(min: number, max: number) { return min + Math.random() * (max - min); }

	const generateSimulatedEvents = useCallback((baseLat: number, baseLng: number, perCategory = 12): GeoEvent[] => {
		const out: GeoEvent[] = [];
		SIM_CATEGORIES.forEach(cat => {
			if (!activeCategories.has(cat.key)) return;
			const { dLat, dLng } = kmToDeg(cat.spreadKm, baseLat);
			for (let i = 0; i < perCategory; i++) {
				const lat = baseLat + (Math.random() - 0.5) * dLat;
				const lng = baseLng + (Math.random() - 0.5) * dLng;
				const weight = Math.round(randomBetween(cat.weightRange[0], cat.weightRange[1]));
				out.push({
					id: 'sim-' + cat.key + '-' + Math.random().toString(36).slice(2),
					userId: 'simulated',
					lat, lng, weight,
					category: cat.key,
					createdAt: Date.now() - Math.floor(Math.random()*3600_000),
					simulated: true,
					title: `${cat.emoji} ${cat.label} #${i+1}`,
				});
			}
		});
		return out;
	}, [activeCategories]);

	const regenerateSimulation = useCallback(() => {
		if (!simulationActive) return;
		let baseLat = 40.4168, baseLng = -3.7038;
		if (events.length) {
			baseLat = events.reduce((a,e)=>a+e.lat,0)/events.length;
			baseLng = events.reduce((a,e)=>a+e.lng,0)/events.length;
		}
		setSimulatedEvents(generateSimulatedEvents(baseLat, baseLng, simulationCount));
	}, [simulationActive, events, generateSimulatedEvents, simulationCount]);

	const toggleSimulation = useCallback(() => {
		setSimulationActive(prev => {
			if (!prev) {
				// Activar: generar con parámetros actuales
				let baseLat = 40.4168, baseLng = -3.7038;
				if (events.length) {
					baseLat = events.reduce((a,e)=>a+e.lat,0)/events.length;
					baseLng = events.reduce((a,e)=>a+e.lng,0)/events.length;
				}
				setSimulatedEvents(generateSimulatedEvents(baseLat, baseLng, simulationCount));
			} else {
				// Desactivar: limpiar
				setSimulatedEvents([]);
				setAutoStream(false);
			}
			return !prev;
		});
	}, [events, generateSimulatedEvents, simulationCount]);

	// Intervalo de auto-stream
	useEffect(() => {
		if (simulationActive && autoStream) {
			const id = setInterval(() => {
				regenerateSimulation();
			}, 7000); // cada 7s
			return () => clearInterval(id);
		}
	}, [simulationActive, autoStream, regenerateSimulation]);

	const toggleCategory = useCallback((cat: GeoEvent['category']) => {
		setActiveCategories(prev => {
			const next = new Set(prev);
			if (next.has(cat)) next.delete(cat); else next.add(cat);
			return next;
		});
	}, []);

	useEffect(() => {
		// Si cambia selección o count y la simulación está activa, regenerar
		if (simulationActive) regenerateSimulation();
	}, [activeCategories, simulationCount, simulationActive, regenerateSimulation]);

	// --- Estado para Chat IA simulado ---
	const [chatOpen, setChatOpen] = useState(false);
	const [chatInput, setChatInput] = useState('');
	const [chatSending, setChatSending] = useState(false);
	const [chatMessages, setChatMessages] = useState<{
		id: string; role: 'user' | 'ai'; content: string; ts: number;
	}[]>([{
		id: 'welcome', role: 'ai', content: 'Hola! Soy el asistente (simulado). Pregunta algo sobre tus eventos geolocalizados.', ts: Date.now()
	}]);
	const [chatDebug, setChatDebug] = useState(false);
	const [voiceSessionActive, setVoiceSessionActive] = useState(false);
	const [isSpeaking, setIsSpeaking] = useState(false);
	const conversationRef = useRef<{role:'user'|'assistant';content:string}[]>([]);
	const chatAnim = useRef(new Animated.Value(0)).current;
	const chatListRef = useRef<FlatList<any>>(null);
	// Offset vertical (negativo sube) controlado por arrastre
	const chatOffset = useRef(new Animated.Value(0)).current;
	const dragStartRef = useRef(0);

	const CHAT_MIN_OFFSET = -height * 0.5; // hasta la mitad de la pantalla
	const CHAT_MAX_OFFSET = 0; // posición base (bottom)

	const panResponder = useRef(
		PanResponder.create({
			onStartShouldSetPanResponder: (_, g) => {
				// Sólo si el gesto inicia en el header (usamos tag set en nativeEvent) o muy arriba
				return true;
			},
			onPanResponderGrant: () => {
				dragStartRef.current = (chatOffset as any)._value ?? 0;
			},
			onPanResponderMove: (_, gesture: PanResponderGestureState) => {
				const next = dragStartRef.current + gesture.dy;
				// Limitar
				const clamped = Math.max(CHAT_MIN_OFFSET, Math.min(CHAT_MAX_OFFSET, next));
				chatOffset.setValue(clamped);
			},
			onPanResponderRelease: (_, gesture) => {
				const current = (chatOffset as any)._value ?? 0;
				// Snap lógica simple: si más de 35% arriba, dejar; si no, volver abajo
				const threshold = CHAT_MIN_OFFSET * 0.35; // valor negativo
				let target = 0;
				if (current < threshold) {
					// mantener donde quedó, pero suavizar a límites
					target = current; // ya está en rango
				} else {
					target = 0;
				}
				Animated.spring(chatOffset, { toValue: target, useNativeDriver: true, damping: 18, stiffness: 180, mass: 0.7 })
					.start();
			},
		})
	).current;

	// Obtener sesión y cargar eventos
	useEffect(() => {
		let mounted = true;
		(async () => {
			const { data } = await supabase.auth.getSession();
			if (!mounted) return;
			setSession(data.session ?? null);
			if (data.session) {
				await loadEvents(data.session.user.id);
			}
			setLoadingInitial(false);
		})();
		const { data: sub } = supabase.auth.onAuthStateChange((_event, sess) => {
			setSession(sess);
			if (sess) loadEvents(sess.user.id);
			else setEvents([]);
		});
		return () => {
			mounted = false;
			sub.subscription.unsubscribe();
		};
	}, []);

		const loadEvents = useCallback(async (_userId: string) => {
		try {
			const { data, error } = await supabase
				.from('geoevents')
					.select('id,title,lat,lng,weight,created_at,user_id')
					// Se eliminó el filtro por usuario para mostrar TODOS los eventos (requiere política SELECT global)
				.order('created_at', { ascending: false })
				.limit(500);
			if (error) throw error;
			setEvents(
				(data || []).map(r => ({
					id: r.id,
						// @ts-ignore
						userId: r.user_id,
						// @ts-ignore
					title: r.title,
					lat: r.lat,
					lng: r.lng,
					weight: r.weight,
						// @ts-ignore
					createdAt: new Date(r.created_at).getTime(),
				}))
			);
		} catch (e: any) {
			Alert.alert('Load error', e.message || 'Cannot load events');
		}
	}, []);

	const upsertEventRemote = useCallback(async (draftEv: Partial<GeoEvent>) => {
		if (!session) {
			Alert.alert('Auth required', 'Login first');
			return;
		}
		setPersisting(true);
		try {
			const isEdit = !!draftEv.id;
			const payload: any = {
				title: (draftEv.title || 'Untitled').trim(),
				lat: draftEv.lat,
				lng: draftEv.lng,
				weight: draftEv.weight,
				user_id: session.user.id,
			};
			let result;
			if (isEdit) {
				result = await supabase
					.from('geoevents')
					.update(payload)
					.eq('id', draftEv.id)
					.select()
					.single();
			} else {
				result = await supabase
					.from('geoevents')
					.insert(payload)
					.select()
					.single();
			}
			const { data, error } = result as any;
			if (error) throw error;
			// Merge en estado
			setEvents(prev => {
						if (isEdit) {
							return prev.map(ev => (ev.id === data.id ? { ...ev, title: data.title, weight: data.weight, lat: data.lat, lng: data.lng } : ev));
						}
				return [
					{
						id: data.id,
								userId: data.user_id,
						title: data.title,
						lat: data.lat,
						lng: data.lng,
						weight: data.weight,
						createdAt: new Date(data.created_at).getTime(),
					},
					...prev,
				];
			});
			setDraft(null);
			setEditingEventId(null);
			closePanel();
		} catch (e: any) {
			Alert.alert('Save error', e.message || 'Cannot save event');
		} finally {
			setPersisting(false);
		}
	}, [session]);

	const deleteEvent = useCallback(async (id: string) => {
		if (!session) return;
		Alert.alert('Delete', 'Are you sure?', [
			{ text: 'Cancel', style: 'cancel' },
			{
				text: 'Delete', style: 'destructive', onPress: async () => {
					try {
						const { error } = await supabase.from('geoevents').delete().eq('id', id).eq('user_id', session.user.id);
						if (error) throw error;
						setEvents(prev => prev.filter(e => e.id !== id));
					} catch (e: any) {
						Alert.alert('Delete error', e.message || 'Cannot delete');
					}
				}
			}
		]);
	}, [session]);

  const openPanel = () => {
    setShowPanel(true);
    Animated.timing(panelAnim, { toValue: 1, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  };
  const closePanel = () => {
    Animated.timing(panelAnim, { toValue: 0, duration: 220, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(({ finished }) => {
      if (finished) setShowPanel(false);
    });
  };

	const onLongPress = (e: GestureResponderEvent | any) => {
		if (!session) {
			Alert.alert('Auth required', 'Please log in to create events');
			return;
		}
		const coord = e?.nativeEvent?.coordinate;
		if (!coord) return;
		setDraft({ lat: coord.latitude, lng: coord.longitude, weight: 5, title: '' });
		setEditingEventId(null);
		openPanel();
	};

	const startEdit = (ev: GeoEvent) => {
		if (!session || ev.userId !== session.user.id) {
			return; // sólo permitir editar los propios
		}
    setDraft({ id: ev.id, title: ev.title, lat: ev.lat, lng: ev.lng, weight: ev.weight });
    setEditingEventId(ev.id);
    openPanel();
  };

	// --- Chat handlers ---
	const openChat = () => {
		setChatOpen(true);
		chatOffset.setValue(0); // reset posición
		Animated.timing(chatAnim, { toValue: 1, duration: 260, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
	};
	const closeChat = () => {
		Animated.timing(chatAnim, { toValue: 0, duration: 200, easing: Easing.in(Easing.cubic), useNativeDriver: true }).start(({ finished }) => {
			if (finished) {
				setChatOpen(false);
				chatOffset.setValue(0);
			}
		});
	};
	const toggleChat = () => (chatOpen ? closeChat() : openChat());

	const sendChat = async () => {
		if (!chatInput.trim() || chatSending) return;
		const userMsg = chatInput.trim();
		const userId = Math.random().toString(36).slice(2);
		setChatMessages(m => [...m, { id: userId, role: 'user', content: userMsg, ts: Date.now() }]);
		// Sincronizar historial para agente de voz
		try { conversationRef.current.push({ role: 'user', content: userMsg }); } catch {}
		setChatInput('');
		setChatSending(true);
		requestAnimationFrame(() => chatListRef.current?.scrollToEnd({ animated: true }));

		// Si falta la URL base, usamos fallback simulado
		if (!N8N_BASE_URL) {
			const fallbackId = Math.random().toString(36).slice(2);
			const visibleCount = events.filter(ev => ev.weight >= filterMinWeight).length;
			const sample = events[0]?.title || 'ningún evento';
			setTimeout(() => {
				setChatMessages(m => [...m, { id: fallbackId, role: 'ai', content: `Configura n8nBaseUrl en extra. Eco: ${userMsg}. Eventos visibles: ${visibleCount}. Ejemplo: ${sample}.`, ts: Date.now() }]);
				setChatSending(false);
				requestAnimationFrame(() => chatListRef.current?.scrollToEnd({ animated: true }));
			}, 600);
			return;
		}

		// Construir endpoint final
		const url = `${N8N_BASE_URL.replace(/\/$/, '')}${N8N_WEBHOOK_PATH.startsWith('/') ? N8N_WEBHOOK_PATH : '/' + N8N_WEBHOOK_PATH}`;

		// Log detallado de la petición
		console.log('[n8n REQUEST]', {
			url,
			mode: N8N_AUTH_MODE,
			hasJWT: !!N8N_JWT,
			message: userMsg.slice(0, 30)
		});

		// clinicId para memoria del agente (sessionKey en n8n)
		const bodyPayload = {
			message: userMsg,
			clinicId: session?.user?.id || 'demo-clinic-1',
		};

		let aborted = false;
		const controller = new AbortController();
		const timeout = setTimeout(() => {
			aborted = true;
			controller.abort();
		}, 30000); // 30s timeout

		try {
			// Construir headers según modo
			const buildHeaders = (skipAuth = false): Record<string, string> => {
				const h: Record<string, string> = { 'Content-Type': 'application/json' };
				if (!skipAuth && N8N_AUTH_MODE !== 'none') {
					if (N8N_AUTH_MODE === 'jwt' && N8N_JWT) {
						h.Authorization = `Bearer ${N8N_JWT}`;
						console.log('[n8n] Usando JWT auth');
					}
					else if (N8N_AUTH_MODE === 'apikey' && N8N_API_KEY) {
						h[N8N_API_KEY_HEADER] = N8N_API_KEY;
						console.log('[n8n] Usando API Key auth');
					}
					else if (N8N_AUTH_MODE === 'basic' && N8N_BASIC_USER && N8N_BASIC_PASS) {
						const token = toBase64(`${N8N_BASIC_USER}:${N8N_BASIC_PASS}`);
						h.Authorization = `Basic ${token}`;
						console.log('[n8n] Usando Basic auth');
					}
				} else {
					console.log('[n8n] Sin autenticación (mode=none)');
				}
				return h;
			};

			const attempt = async (variant: 'auth' | 'noauth') => {
				return fetch(url, {
					method: 'POST',
					headers: buildHeaders(variant === 'noauth'),
					body: JSON.stringify(bodyPayload),
					signal: controller.signal,
				});
			};

			let res = await attempt('auth');
			let triedNoAuth = false;
			if ((res.status === 401 || res.status === 403) && N8N_AUTH_MODE !== 'none') {
				triedNoAuth = true;
				const warnId = Math.random().toString(36).slice(2);
				setChatMessages(m => [...m, { id: warnId, role: 'ai', content: `Auth fallo (HTTP ${res.status}). Intento sin autenticación...`, ts: Date.now() }]);
				res = await attempt('noauth');
			}

			clearTimeout(timeout);
			const rawDetail = await (async () => { try { return await res.text(); } catch { return ''; } })();
			
			if (chatDebug) {
				const dbgRaw = Math.random().toString(36).slice(2);
				setChatMessages(m => [...m, { id: dbgRaw, role: 'ai', content: `[debug raw] HTTP ${res.status} body="${rawDetail.slice(0,100)}..."`, ts: Date.now() }]);
			}

			if (!res.ok) {
				const snippet = rawDetail.slice(0, 160);
				throw new Error(`HTTP ${res.status}${snippet ? ' - ' + snippet : ''}`);
			}

			// Tu workflow n8n devuelve directamente el output del agente (texto plano)
			// Si viene JSON estructurado lo parseamos, sino usamos texto directo
			let aiText = rawDetail || '(respuesta vacía)';
			
			try {
				const parsed = JSON.parse(rawDetail);
				if (parsed && typeof parsed === 'object') {
					// Prioridad: output > reply > message > text > result
					if (parsed.output) aiText = parsed.output;
					else if (parsed.reply) aiText = parsed.reply;
					else if (parsed.message) aiText = parsed.message;
					else if (parsed.text) aiText = parsed.text;
					else if (parsed.result) aiText = JSON.stringify(parsed.result, null, 2);
					else aiText = JSON.stringify(parsed, null, 2);
				}
			} catch {
				// No es JSON, es texto directo (caso esperado con tu workflow actual)
				aiText = rawDetail.trim();
			}

			const aiId = Math.random().toString(36).slice(2);
			setChatMessages(m => [...m, { id: aiId, role: 'ai', content: aiText, ts: Date.now() }]);
			try { conversationRef.current.push({ role: 'assistant', content: aiText }); } catch {}
			
			if (chatDebug) {
				const dbgId = Math.random().toString(36).slice(2);
				setChatMessages(m => [...m, { id: dbgId, role: 'ai', content: `[debug] modo=${N8N_AUTH_MODE} triedNoAuth=${triedNoAuth} len=${aiText.length}`, ts: Date.now() }]);
			}
		} catch (err: any) {
			const aiErrId = Math.random().toString(36).slice(2);
			let msg = aborted ? 'Tiempo de espera excedido (timeout).' : `Error IA: ${err.message}`;
			
			if (/HTTP 404/.test(err.message)) {
				msg = '❌ Webhook n8n NO está activo.\n\n';
				msg += '🔧 SOLUCIÓN:\n';
				msg += '1. Abre n8n: https://control.tecnocloud.com\n';
				msg += '2. Abre tu workflow\n';
				msg += '3. Haz clic en "Execute Workflow" (botón play ▶️)\n';
				msg += '4. El nodo Webhook debe mostrar "Waiting for webhook call"\n';
				msg += '5. Vuelve aquí y envía otro mensaje\n\n';
				msg += '💡 Tip: Deja el workflow ejecutándose mientras usas la app.';
				if (chatDebug) msg += `\n[Path: ${N8N_WEBHOOK_PATH}]`;
			}
			else if (/HTTP 401/.test(err.message)) {
				msg += '\n401: Credencial faltante/incorrecta.';
				msg += '\nRevisa:';
				msg += '\n• n8nAuthMode coincide con configuración del webhook (none/jwt/apiKey/basic).';
				msg += '\n• Si usas JWT, el secreto en n8n y el token enviado coinciden.';
				msg += '\n• Si usas apiKey, cabecera '+N8N_API_KEY_HEADER+' y valor correcto.';
			}
			else if (/HTTP 403/.test(err.message)) {
				msg += '\n403: Acceso denegado. Proxy o credencial inválida.';
			}
			
			if (chatDebug && !msg.includes('404')) {
				msg += `\n[debug base=${N8N_BASE_URL} path=${N8N_WEBHOOK_PATH} mode=${N8N_AUTH_MODE}]`;
			}
			setChatMessages(m => [...m, { id: aiErrId, role: 'ai', content: msg, ts: Date.now() }]);
		} finally {
			setChatSending(false);
			requestAnimationFrame(() => chatListRef.current?.scrollToEnd({ animated: true }));
		}
	};

  const handleSave = () => {
    if (!draft?.lat || !draft?.lng || !draft.weight) return;
    upsertEventRemote(draft);
  };

  const handleLogout = async () => {
    try {
      await supabase.auth.signOut();
      setSession(null);
      setEvents([]);
      // Redirigir a la ruta raíz
      router.replace('/');
    } catch (error: any) {
      console.error('Error al cerrar sesión:', error);
      const id = Math.random().toString(36).slice(2);
      setChatMessages(m => [...m, { id, role: 'ai', content: `❌ Error: ${error.message}`, ts: Date.now() }]);
    }
  };

	// Combinar reales + simulados (si activo) antes de filtrar por peso
	const combinedEvents = useMemo(() => simulationActive ? [...simulatedEvents, ...events] : events, [simulationActive, simulatedEvents, events]);
	const filteredEvents = useMemo(() => combinedEvents.filter(ev => ev.weight >= filterMinWeight), [combinedEvents, filterMinWeight]);

	// Heatmap points transform
  const heatmapPoints = useMemo(
		() =>
			filteredEvents.map(ev => ({
				latitude: ev.lat,
				longitude: ev.lng,
				weight: ev.weight,
			})),
		[filteredEvents]
	);

  const maxWeight = useMemo(() => (filteredEvents.length ? Math.max(...filteredEvents.map(e => e.weight)) : 10), [filteredEvents]);

  const panelTranslate = panelAnim.interpolate({ inputRange: [0, 1], outputRange: [300, 0] });
  const panelOpacity = panelAnim.interpolate({ inputRange: [0, 1], outputRange: [0, 1] });

  const weightColor = (w: number) => {
    if (w >= 8) return palette.cabaret;
    if (w >= 6) return palette.bittersweet;
    if (w >= 4) return palette.selectiveYellow;
    if (w >= 2) return palette.energyYellow;
    return palette.vistaBlue;
  };

		const renderEvent = useCallback(({ item }: { item: GeoEvent }) => {
			const isOwner = session?.user.id === item.userId;
			return (
				<TouchableOpacity
					style={styles.eventItem}
					onPress={() => startEdit(item)}
					onLongPress={() => isOwner && deleteEvent(item.id)}
					disabled={!isOwner}
				>
					<View style={[styles.weightDot, { backgroundColor: weightColor(item.weight) }]} />
					<View style={{ flex: 1 }}>
						<Text style={styles.eventTitle}>{item.title}</Text>
						<Text style={styles.eventMeta}>
							w:{item.weight} lat:{item.lat.toFixed(4)} lng:{item.lng.toFixed(4)}
						</Text>
						<Text style={styles.eventMeta} numberOfLines={1}>user:{item.userId.slice(0, 8)}</Text>
					</View>
					{isOwner && editingEventId === item.id && <Text style={styles.editBadge}>EDIT</Text>}
					{!isOwner && <Text style={styles.readOnlyTag}>VIEW</Text>}
				</TouchableOpacity>
			);
		}, [editingEventId, session]);

  const mapUnavailable = MapView === View; // fallback si no cargó el módulo

	return (
		<View style={styles.root}>
			{loadingInitial && (
				<View style={styles.loadingOverlay}>
					<ActivityIndicator size="large" color={palette.cabaret} />
					<Text style={styles.loadingText}>Loading events...</Text>
				</View>
			)}
			{mapUnavailable ? (
				<View style={styles.mapFallback}>
					<Text style={styles.fallbackTitle}>react-native-maps no instalado</Text>
					<Text style={styles.fallbackText}>Instala la dependencia para ver el mapa y el heatmap.</Text>
					<Text style={styles.fallbackCode}>npx expo install react-native-maps</Text>
				</View>
			) : (
				<MapView
					style={StyleSheet.absoluteFill}
					provider={'google'}
					initialRegion={{
						latitude: 40.4168,
						longitude: -3.7038,
						latitudeDelta: 0.02,
						longitudeDelta: 0.02,
					}}
					onLongPress={onLongPress}
				>
					{!!Heatmap && heatmapPoints.length > 0 && (
						<Heatmap
							points={heatmapPoints}
							opacity={0.7}
							radius={40}
							maxIntensity={maxWeight}
							gradient={
								Platform.OS === 'ios'
									? undefined
									: {
											colors: [
												palette.vistaBlue,
												palette.energyYellow,
												palette.selectiveYellow,
												palette.bittersweet,
												palette.cabaret,
											],
											startPoints: [0.01, 0.25, 0.45, 0.7, 1.0],
											colorMapSize: 256,
										}
							}
						/>
					)}
				</MapView>
			)}

			{/* Barra superior */}
			<View style={styles.topBar} pointerEvents="box-none">
				<View style={styles.topCard}>
					<View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
						<View style={{ flex: 1 }}>
							<Text style={styles.title}>GEOPLANT Heat Events</Text>
							<Text style={styles.subtitle}>Long press on the map to add an event</Text>
						</View>
						{session && (
							<TouchableOpacity 
								onPress={handleLogout}
								style={{
									backgroundColor: '#fee',
									paddingHorizontal: 12,
									paddingVertical: 8,
									borderRadius: 12,
									marginLeft: 8,
								}}
							>
								<Text style={{ fontSize: 11, fontWeight: '600', color: '#d83b68' }}>
									🚪 Cerrar Sesión
								</Text>
							</TouchableOpacity>
						)}
										<TouchableOpacity
											onPress={toggleSimulation}
											style={{
												backgroundColor: simulationActive ? '#133d2b' : '#dff5ec',
												paddingHorizontal: 12,
												paddingVertical: 8,
												borderRadius: 12,
												marginLeft: 8,
											}}
										>
											<Text style={{ fontSize: 11, fontWeight: '600', color: simulationActive ? '#fff' : '#1d4635' }}>
												{simulationActive ? '✖ Quitar Sim' : '⚙ Simular'}
											</Text>
										</TouchableOpacity>
					</View>
					<View style={styles.filterRow}>
						<Text style={styles.filterLabel}>Min weight: {filterMinWeight}</Text>
						<View style={styles.filterButtons}>
							{[1, 3, 5, 7, 9].map(v => (
								<TouchableOpacity
									key={v}
									style={[styles.filterBtn, filterMinWeight === v && styles.filterBtnActive]}
									onPress={() => setFilterMinWeight(v)}
								>
									<Text style={[styles.filterBtnText, filterMinWeight === v && styles.filterBtnTextActive]}>{v}</Text>
								</TouchableOpacity>
							))}
						</View>
						{simulationActive && (
							<View style={{ marginTop: 10 }}>
								<Text style={{ fontSize:11, fontWeight:'700', color:'#1c3d31', marginBottom:4 }}>Simulación</Text>
								<View style={{ flexDirection:'row', flexWrap:'wrap', alignItems:'center' }}>
									{SIM_CATEGORIES.map(c => {
										const active = activeCategories.has(c.key);
										return (
											<TouchableOpacity key={c.key}
												onPress={() => toggleCategory(c.key)}
												style={{ flexDirection:'row', alignItems:'center', paddingHorizontal:10, paddingVertical:6, borderRadius:14, marginRight:6, marginBottom:6, backgroundColor: active ? '#134d37' : '#e1eee9' }}>
												<Text style={{ fontSize:12, fontWeight:'600', color: active ? '#fff' : '#254e3e' }}>{c.emoji} {c.label}</Text>
											</TouchableOpacity>
										);
									})}
								</View>
								<View style={{ flexDirection:'row', alignItems:'center', marginTop:8 }}>
									<Text style={{ fontSize:11, color:'#2c4c3e', marginRight:8 }}>Cant/categoría: {simulationCount}</Text>
									<View style={{ flexDirection:'row', alignItems:'center' }}>
										<TouchableOpacity onPress={() => setSimulationCount(c => Math.max(1, c-1))} style={{ backgroundColor:'#e4f1ec', paddingHorizontal:10, paddingVertical:6, borderRadius:10, marginRight:6 }}><Text style={{ fontSize:14, fontWeight:'700', color:'#214b39' }}>-</Text></TouchableOpacity>
										<TouchableOpacity onPress={() => setSimulationCount(c => Math.min(40, c+1))} style={{ backgroundColor:'#e4f1ec', paddingHorizontal:10, paddingVertical:6, borderRadius:10, marginRight:12 }}><Text style={{ fontSize:14, fontWeight:'700', color:'#214b39' }}>+</Text></TouchableOpacity>
										<TouchableOpacity onPress={regenerateSimulation} style={{ backgroundColor:'#133d2b', paddingHorizontal:12, paddingVertical:8, borderRadius:12, marginRight:8 }}>
											<Text style={{ fontSize:11, fontWeight:'600', color:'#fff' }}>Regen</Text>
										</TouchableOpacity>
										<TouchableOpacity onPress={() => setAutoStream(a => !a)} style={{ backgroundColor: autoStream ? '#cb3569' : '#e4f1ec', paddingHorizontal:12, paddingVertical:8, borderRadius:12 }}>
											<Text style={{ fontSize:11, fontWeight:'600', color: autoStream ? '#fff' : '#255140' }}>{autoStream ? 'Streaming ON' : 'Streaming OFF'}</Text>
										</TouchableOpacity>
									</View>
								</View>
								<Text style={{ fontSize:10, color:'#5d7d70', marginTop:6 }}>Regen manual o activar streaming (cada 7s). No se guarda en la base.</Text>
							</View>
						)}
					</View>
				</View>
			</View>

			{/* Lista lateral (bottom) */}
			<View style={styles.eventListWrap}>
				<FlatList
					data={filteredEvents.slice(-6).reverse()}
						// mostrar últimos 6
					keyExtractor={item => item.id}
					renderItem={(info) => {
						const el = info.item;
						return (
							<View>
								{renderEvent(info)}
								{el.simulated && <Text style={{ position:'absolute', top:4, right:8, fontSize:9, fontWeight:'700', color:'#cb3569' }}>SIM</Text>}
							</View>
						);
					}}
					horizontal
					showsHorizontalScrollIndicator={false}
					contentContainerStyle={{ paddingHorizontal: 12 }}
				/>
			</View>

			{/* Leyenda simulación */}
			{simulationActive && (
				<View style={{ position:'absolute', bottom: 170, left: 12, backgroundColor:'#ffffffd9', padding:10, borderRadius:14, shadowColor:'#000', shadowOpacity:0.08, shadowRadius:6 }}>
					<Text style={{ fontSize:12, fontWeight:'700', color:'#214335', marginBottom:4 }}>Simulación activa</Text>
					{SIM_CATEGORIES.map(c => (
						<Text key={c.key} style={{ fontSize:11, color:'#345a49' }}>{c.emoji} {c.label}</Text>
					))}
					<Text style={{ fontSize:10, color:'#5d7d70', marginTop:4 }}>Eventos no persistidos</Text>
				</View>
			)}

			{/* Panel creación */}
			{showPanel && (
				<Animated.View
					style={[
						styles.createPanel,
						{ transform: [{ translateY: panelTranslate }], opacity: panelOpacity },
					]}
				>
					<View style={styles.panelHeader}>
						<Text style={styles.panelTitle}>{editingEventId ? 'Edit Event' : 'New Event'}</Text>
						<TouchableOpacity onPress={closePanel} style={styles.closeBtn}>
							<Text style={styles.closeTxt}>×</Text>
						</TouchableOpacity>
					</View>
					{draft && (
						<>
							<Text style={styles.coordText}>Lat: {draft.lat?.toFixed(5)} | Lng: {draft.lng?.toFixed(5)}</Text>
							<View style={styles.fieldBlock}>
								<Text style={styles.fieldLabel}>Title</Text>
								<TextInput
									placeholder="Event title"
									value={draft.title}
									onChangeText={t => setDraft(d => ({ ...d!, title: t }))}
									style={styles.fieldInput}
									placeholderTextColor="#90a29b"
								/>
							</View>
							<View style={styles.fieldBlock}>
								<Text style={styles.fieldLabel}>Weight (1-10)</Text>
								<View style={styles.weightRow}>
									{[1,2,3,4,5,6,7,8,9,10].map(w => (
										<TouchableOpacity
											key={w}
											style={[styles.weightBox, (draft.weight||0) === w && { backgroundColor: weightColor(w) }]}
											onPress={() => setDraft(d => ({ ...d!, weight: w }))}
										>
											<Text style={[styles.weightText, (draft.weight||0) === w && { color: '#fff', fontWeight: '700' }]}>{w}</Text>
										</TouchableOpacity>
									))}
								</View>
							</View>
							<TouchableOpacity style={[styles.saveBtn, persisting && { opacity: 0.6 }]} onPress={handleSave} disabled={persisting}>
								{persisting ? <ActivityIndicator color="#fff" /> : <Text style={styles.saveBtnTxt}>{editingEventId ? 'Update Event' : 'Save Event'}</Text>}
							</TouchableOpacity>
						</>
					)}
				</Animated.View>
			)}

			{/* FAB Chat */}
			<TouchableOpacity style={styles.chatFab} onPress={toggleChat} activeOpacity={0.85}>
				<Text style={styles.chatFabTxt}>{chatOpen ? 'Cerrar' : 'Chat'}</Text>
			</TouchableOpacity>

			{/* Panel Chat */}
			{chatOpen && (
				<Animated.View
					{...panResponder.panHandlers}
					style={[
						styles.chatPanel,
						{
							transform: [
								{ translateY: chatAnim.interpolate({ inputRange: [0, 1], outputRange: [260, 0] }) },
								{ translateY: chatOffset },
							],
							opacity: chatAnim,
						},
					]}
				>
					<View style={styles.dragHandleWrap}>
						<View style={styles.dragHandleBar} />
					</View>
					<View style={styles.chatHeader}>
						<Text style={styles.chatTitle}>Asistente IA</Text>
						<TouchableOpacity onPress={() => { setChatDebug(d => !d); const id = Math.random().toString(36).slice(2); setChatMessages(m => [...m, { id, role: 'ai', content: `Debug ${!chatDebug ? 'activado' : 'desactivado'}`, ts: Date.now() }]); }} style={[styles.chatCloseBtn,{marginRight:6}]}> 
							<Text style={styles.chatCloseTxt}>{chatDebug ? '🐞' : 'ℹ️'}</Text>
						</TouchableOpacity>
						<TouchableOpacity onPress={closeChat} style={styles.chatCloseBtn}><Text style={styles.chatCloseTxt}>×</Text></TouchableOpacity>
					</View>
					<FlatList
						ref={chatListRef}
						data={chatMessages.slice(-100)}
						keyExtractor={m => m.id}
						style={styles.chatMessages}
						contentContainerStyle={{ paddingVertical: 6, paddingHorizontal: 10 }}
						renderItem={({ item }) => (
							<View style={[styles.bubble, item.role === 'user' ? styles.bubbleUser : styles.bubbleAI]}>
								<Text style={styles.bubbleText}>{item.content}</Text>
							</View>
						)}
					/>
					<View style={styles.chatInputRow}>
						<TextInput
							style={styles.chatInput}
							placeholder="Escribe tu mensaje..."
							placeholderTextColor="#90a29b"
							value={chatInput}
							onChangeText={setChatInput}
							onSubmitEditing={sendChat}
							editable={!chatSending}
							returnKeyType="send"
						/>
						<TouchableOpacity style={[styles.chatSendBtn, chatSending && { opacity: 0.6 }]} disabled={chatSending} onPress={sendChat}>
							<Text style={styles.chatSendTxt}>{chatSending ? '...' : 'Enviar'}</Text>
						</TouchableOpacity>
					</View>
				</Animated.View>
			)}
		</View>
	);
}

const styles = StyleSheet.create({
	root: { flex: 1, backgroundColor: palette.bg },
	loadingOverlay: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: '#ffffffcc', zIndex: 50 },
	loadingText: { marginTop: 12, fontSize: 14, fontWeight: '600', color: palette.textDark },
	mapFallback: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
	fallbackTitle: { fontSize: 18, fontWeight: '700', color: palette.textDark, marginBottom: 8 },
	fallbackText: { fontSize: 14, color: '#566a60', textAlign: 'center', marginBottom: 8 },
	fallbackCode: { fontFamily: Platform.select({ ios: 'Courier', android: 'monospace' }), fontSize: 13, color: palette.cabaret },
	topBar: { position: 'absolute', top: 0, left: 0, right: 0, paddingTop: Platform.OS === 'ios' ? 54 : 28, paddingHorizontal: 14 },
	topCard: { backgroundColor: '#ffffffdd', borderRadius: 20, padding: 14, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 3 },
	title: { fontSize: 16, fontWeight: '700', color: palette.textDark },
	subtitle: { fontSize: 12, color: '#5d7369', marginTop: 2 },
	filterRow: { marginTop: 10 },
	filterLabel: { fontSize: 12, fontWeight: '600', color: '#2f5141', marginBottom: 6 },
	filterButtons: { flexDirection: 'row' },
	filterBtn: { paddingVertical: 4, paddingHorizontal: 10, borderRadius: 14, backgroundColor: '#e2efe9', marginRight: 6 },
	filterBtnActive: { backgroundColor: palette.cabaret },
	filterBtnText: { fontSize: 12, fontWeight: '500', color: '#325244' },
	filterBtnTextActive: { color: '#fff' },
	eventListWrap: { position: 'absolute', bottom: 22, left: 0, right: 0 },
	eventItem: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#ffffffdd', paddingVertical: 10, paddingHorizontal: 12, borderRadius: 16, marginRight: 10, minWidth: width * 0.5, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 6, shadowOffset: { width: 0, height: 3 }, elevation: 2 },
	weightDot: { width: 14, height: 14, borderRadius: 7, marginRight: 10 },
	eventTitle: { fontSize: 13, fontWeight: '700', color: palette.textDark },
	eventMeta: { fontSize: 11, color: '#587064', marginTop: 2 },
	createPanel: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: '#ffffffee', borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: 20, paddingTop: 18, paddingBottom: 32, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 18, shadowOffset: { width: 0, height: -4 }, elevation: 16 },
	panelHeader: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
	panelTitle: { flex: 1, fontSize: 18, fontWeight: '700', color: palette.textDark },
	closeBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#e8f3ef', alignItems: 'center', justifyContent: 'center' },
	closeTxt: { fontSize: 20, fontWeight: '600', color: '#356452' },
	coordText: { fontSize: 12, color: '#4d6b5d', marginBottom: 10 },
	fieldBlock: { marginBottom: 16 },
	fieldLabel: { fontSize: 12, fontWeight: '600', letterSpacing: 0.5, color: '#2f4e40', marginBottom: 6 },
	fieldInput: { borderWidth: 1, borderColor: '#c8dad2', borderRadius: 14, paddingHorizontal: 12, paddingVertical: Platform.OS === 'ios' ? 12 : 8, fontSize: 14, color: palette.textDark, backgroundColor: '#fff' },
	weightRow: { flexDirection: 'row', flexWrap: 'wrap' },
	weightBox: { width: (width - 40 - 20) / 10 - 2, aspectRatio: 1, backgroundColor: '#e3efe9', borderRadius: 8, alignItems: 'center', justifyContent: 'center', marginRight: 2, marginBottom: 6 },
	weightText: { fontSize: 11, fontWeight: '600', color: '#294a3c' },
	saveBtn: { marginTop: 6, backgroundColor: palette.cabaret, paddingVertical: 14, borderRadius: 18, alignItems: 'center', justifyContent: 'center', shadowColor: palette.cabaret, shadowOpacity: 0.25, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
	saveBtnTxt: { color: '#fff', fontSize: 15, fontWeight: '700', letterSpacing: 0.5 },
		editBadge: { fontSize: 10, fontWeight: '700', color: '#d83b68', marginLeft: 6 },
		readOnlyTag: { fontSize: 10, fontWeight: '600', color: '#5d7369', marginLeft: 6 },
		// --- Chat styles ---
		chatFab: { position: 'absolute', bottom: 100, right: 18, backgroundColor: palette.cabaret, paddingHorizontal: 18, paddingVertical: 14, borderRadius: 30, shadowColor: palette.cabaret, shadowOpacity: 0.28, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
		chatFabTxt: { color: '#fff', fontSize: 14, fontWeight: '700' },
		chatPanel: { position: 'absolute', left: 0, right: 0, bottom: 0, backgroundColor: '#fefefe', borderTopLeftRadius: 28, borderTopRightRadius: 28, maxHeight: height * 0.55, shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 20, shadowOffset: { width: 0, height: -4 }, elevation: 30 },
		chatHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingTop: 16, paddingBottom: 8 },
		chatTitle: { flex: 1, fontSize: 16, fontWeight: '700', color: palette.textDark },
		chatCloseBtn: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#e9f3ef', alignItems: 'center', justifyContent: 'center' },
		chatCloseTxt: { fontSize: 20, fontWeight: '600', color: '#355f4d' },
		chatMessages: { flexGrow: 0 },
		chatInputRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1, borderColor: '#e3ece8' },
		chatInput: { flex: 1, borderWidth: 1, borderColor: '#c8dad2', backgroundColor: '#fff', borderRadius: 18, paddingHorizontal: 14, paddingVertical: Platform.OS === 'ios' ? 12 : 8, fontSize: 14, color: palette.textDark, marginRight: 10 },
		chatSendBtn: { backgroundColor: palette.cabaret, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
		chatSendTxt: { color: '#fff', fontSize: 13, fontWeight: '700' },
		bubble: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 16, marginBottom: 8, maxWidth: '90%' },
		bubbleUser: { backgroundColor: palette.cabaret, alignSelf: 'flex-end' },
		bubbleAI: { backgroundColor: '#e4f1ec', alignSelf: 'flex-start' },
		bubbleText: { color: '#1d3027', fontSize: 13, lineHeight: 18 },
		dragHandleWrap: { paddingTop: 8, alignItems: 'center' },
		dragHandleBar: { width: 46, height: 5, borderRadius: 3, backgroundColor: '#d2e3dc', marginBottom: 4 },
});

