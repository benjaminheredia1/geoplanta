import { supabase } from '@/ib/supabase';
import { MaterialIcons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
	ActivityIndicator,
	Alert,
	Animated,
	KeyboardAvoidingView,
	Platform,
	Pressable,
	ScrollView,
	StyleSheet,
	Text,
	TextInput,
	TouchableOpacity,
	View,
} from 'react-native';

// Tropical Oasis Palette
const Colors = {
	vistaBlue: '#88d8b0',
	energyYellow: '#f6d55a',
	bittersweet: '#ff6e61',
	selectiveYellow: '#fab700',
	cabaret: '#d83b68',
	bg: '#f4faf7',
	textDark: '#234636',
};

export default function LoginScreen() {
	const router = useRouter();
	const [email, setEmail] = useState('');
	const [password, setPassword] = useState('');
	const [confirmPassword, setConfirmPassword] = useState('');
	const [mode, setMode] = useState<'login' | 'register' | 'reset'>('login');
	const [resetEmailSent, setResetEmailSent] = useState(false);
	const [showPassword, setShowPassword] = useState(false);
	const [loading, setLoading] = useState(false);
	const [errors, setErrors] = useState<{ email?: string; password?: string; confirm?: string }>({});
	const [authChecked, setAuthChecked] = useState(false);

	// Animations
	const fade = useRef(new Animated.Value(0)).current;
	const slide = useRef(new Animated.Value(40)).current;

	useEffect(() => {
		Animated.parallel([
			Animated.timing(fade, { toValue: 1, duration: 600, useNativeDriver: true }),
			Animated.timing(slide, { toValue: 0, duration: 600, useNativeDriver: true }),
		]).start();
	}, [fade, slide]);

	function validate() {
		const next: { email?: string; password?: string; confirm?: string } = {};
		if (!email.trim()) next.email = 'Email is required';
		else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) next.email = 'Invalid email';
		if (mode !== 'reset') {
			if (!password) next.password = 'Password required';
			else if (password.length < 6) next.password = 'Min 6 characters';
			if (mode === 'register') {
				if (!confirmPassword) next.confirm = 'Confirm password';
				else if (confirmPassword !== password) next.confirm = 'Passwords do not match';
			}
		}
		setErrors(next);
		return Object.keys(next).length === 0;
	}

	// Detect existing session -> redirect
	useEffect(() => {
		(async () => {
			const { data } = await supabase.auth.getSession();
			if (data.session) {
				// Ya autenticado
				router.replace('/inicio');
			}
			setAuthChecked(true);
		})();
		const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => {
			if (session) router.replace('/inicio');
		});
		return () => sub.subscription.unsubscribe();
	}, [router]);

	async function handleAuth() {
		if (!validate()) return;
		try {
			setLoading(true);
			if (mode === 'login') {
				const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
				if (error) throw error;
				Alert.alert('Success', 'Welcome back!');
			} else if (mode === 'register') {
				const { error } = await supabase.auth.signUp({ email: email.trim(), password });
				if (error) throw error;
				Alert.alert('Verify', 'Check your email to confirm your account.');
			} else if (mode === 'reset') {
				const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: 'https://example.com/auth/callback' });
				if (error) throw error;
				setResetEmailSent(true);
				Alert.alert('Email sent', 'Follow the instructions in your inbox.');
			}
		} catch (e: any) {
			Alert.alert('Auth Error', e.message || 'Unexpected error');
		} finally {
			setLoading(false);
		}
	}

	function switchMode(next: 'login' | 'register' | 'reset') {
		setMode(next);
		setErrors({});
		setResetEmailSent(false);
	}

	return (
		<KeyboardAvoidingView
			style={{ flex: 1 }}
			behavior={Platform.OS === 'ios' ? 'padding' : undefined}
		>
			<ScrollView
				contentContainerStyle={{ flexGrow: 1 }}
				keyboardShouldPersistTaps="handled"
				style={{ backgroundColor: Colors.bg }}
			>
				<View style={styles.container}>
					<Animated.View
						style={{
							width: '100%',
							opacity: fade,
							transform: [{ translateY: slide }],
						}}
					>
						{/* Logo / Brand */}
						<View style={styles.brandWrap}>
							<View style={styles.logoCircle}>
								<MaterialIcons name="local-florist" size={42} color={Colors.vistaBlue} />
							</View>
							<Text style={styles.appTitle}>GEOPLANT</Text>
							<Text style={styles.subtitle}>
								{mode === 'login' && 'Enter your credentials to continue'}
								{mode === 'register' && 'Create your account to start mapping'}
								{mode === 'reset' && 'Recover access to your account'}
							</Text>
						</View>

						{/* Form */}
						<View style={styles.formCard}>
							{/* Email */}
							<View style={styles.fieldGroup}>
								<Text style={styles.label}>Email</Text>
								<View style={[styles.inputWrapper, errors.email && styles.inputError]}>
									<MaterialIcons
										name="mail-outline"
										size={20}
										color={errors.email ? Colors.bittersweet : '#5e6f66'}
										style={styles.inputIcon}
									/>
									<TextInput
										placeholder="you@example.com"
										placeholderTextColor="#8ca398"
										autoCapitalize="none"
										keyboardType="email-address"
										value={email}
										onChangeText={setEmail}
										style={styles.input}
										returnKeyType="next"
									/>
								</View>
								{errors.email && <Text style={styles.errorText}>{errors.email}</Text>}
							</View>

							{mode !== 'reset' && (
								<View style={styles.fieldGroup}>
									<Text style={styles.label}>Password</Text>
									<View style={[styles.inputWrapper, errors.password && styles.inputError]}>
										<MaterialIcons
											name="lock-outline"
											size={20}
											color={errors.password ? Colors.bittersweet : '#5e6f66'}
											style={styles.inputIcon}
										/>
										<TextInput
											placeholder="••••••••"
											placeholderTextColor="#8ca398"
											secureTextEntry={!showPassword}
											value={password}
											onChangeText={setPassword}
											style={styles.input}
											returnKeyType={mode === 'register' ? 'next' : 'done'}
											onSubmitEditing={() => mode === 'login' && handleAuth()}
										/>
										<Pressable onPress={() => setShowPassword(p => !p)} style={styles.eyeButton}>
											<MaterialIcons
												name={showPassword ? 'visibility-off' : 'visibility'}
												size={20}
												color="#5e6f66"
											/>
										</Pressable>
									</View>
									{errors.password && <Text style={styles.errorText}>{errors.password}</Text>}
								</View>
							)}

							{mode === 'register' && (
								<View style={styles.fieldGroup}>
									<Text style={styles.label}>Confirm Password</Text>
									<View style={[styles.inputWrapper, errors.confirm && styles.inputError]}>
										<MaterialIcons name="lock-outline" size={20} color={errors.confirm ? Colors.bittersweet : '#5e6f66'} style={styles.inputIcon} />
										<TextInput
											placeholder="••••••••"
											placeholderTextColor="#8ca398"
											secureTextEntry={!showPassword}
											value={confirmPassword}
											onChangeText={setConfirmPassword}
											style={styles.input}
											returnKeyType="done"
											onSubmitEditing={handleAuth}
										/>
									</View>
									{errors.confirm && <Text style={styles.errorText}>{errors.confirm}</Text>}
								</View>
							)}

							{mode === 'reset' && resetEmailSent && (
								<Text style={{ color: Colors.vistaBlue, fontSize: 12, marginBottom: 12 }}>Reset email sent. Check your inbox.</Text>
							)}

							{/* Forgot / Spacer */}
							{mode === 'login' && (
								<TouchableOpacity style={styles.forgotBtn} onPress={() => switchMode('reset')}> 
									<Text style={styles.forgotText}>Forgot password?</Text>
								</TouchableOpacity>
							)}
							{mode === 'reset' && (
								<TouchableOpacity style={styles.forgotBtn} onPress={() => switchMode('login')}> 
									<Text style={styles.forgotText}>Back to login</Text>
								</TouchableOpacity>
							)}

							{/* Submit */}
							<TouchableOpacity
								style={[styles.loginButton, loading && { opacity: 0.7 }]}
								activeOpacity={0.85}
								onPress={handleAuth}
								disabled={loading || !authChecked}
							>
								{loading ? (
									<ActivityIndicator color="#fff" />
								) : (
									<Text style={styles.loginText}>
										{mode === 'login' && 'Sign In'}
										{mode === 'register' && 'Create Account'}
										{mode === 'reset' && 'Send Reset Link'}
									</Text>
								)}
							</TouchableOpacity>

							{/* Divider */}
							<View style={styles.dividerRow}>
								<View style={styles.divider} />
								<Text style={styles.dividerLabel}>or continue with</Text>
								<View style={styles.divider} />
							</View>

							{/* Social (placeholder) */}
							<View style={styles.socialRow}>
								{['google', 'facebook', 'apple'].map(p => (
									<TouchableOpacity
										key={p}
										style={styles.socialButton}
										onPress={() => Alert.alert('Info', `${p} auth not implemented`)}
									>
										<MaterialIcons name="bolt" color={Colors.cabaret} size={20} />
									</TouchableOpacity>
								))}
							</View>

							{/* Mode switch */}
							<View style={styles.signupRow}>
								{mode === 'login' && (
									<>
										<Text style={styles.signupText}>No account? </Text>
										<Pressable onPress={() => switchMode('register')}>
											<Text style={styles.signupLink}>Create one</Text>
										</Pressable>
									</>
								)}
								{mode === 'register' && (
									<>
										<Text style={styles.signupText}>Have an account? </Text>
										<Pressable onPress={() => switchMode('login')}>
											<Text style={styles.signupLink}>Sign in</Text>
										</Pressable>
									</>
								)}
								{mode === 'reset' && (
									<Text style={styles.signupText}>Enter your email to receive a link.</Text>
								)}
							</View>
						</View>
					</Animated.View>
				</View>
			</ScrollView>
		</KeyboardAvoidingView>
	);
}

const styles = StyleSheet.create({
	container: {
		flex: 1,
		paddingHorizontal: 24,
		paddingTop: 48,
		paddingBottom: 32,
		backgroundColor: Colors.bg,
	},
	brandWrap: {
		alignItems: 'center',
		marginBottom: 32,
	},
	logoCircle: {
		width: 84,
		height: 84,
		borderRadius: 28,
		backgroundColor: '#ffffff',
		alignItems: 'center',
		justifyContent: 'center',
		shadowColor: '#000',
		shadowOpacity: 0.08,
		shadowRadius: 8,
		shadowOffset: { width: 0, height: 4 },
		elevation: 4,
		marginBottom: 16,
	},
	appTitle: {
		fontSize: 30,
		fontWeight: '800',
		letterSpacing: 4,
		color: Colors.textDark,
	},
	subtitle: {
		fontSize: 14,
		color: '#5e6f66',
		marginTop: 6,
		textAlign: 'center',
	},
	formCard: {
		backgroundColor: '#ffffffdd',
		borderRadius: 28,
		paddingVertical: 28,
		paddingHorizontal: 22,
		shadowColor: '#000',
		shadowOpacity: 0.06,
		shadowRadius: 16,
		shadowOffset: { width: 0, height: 6 },
		elevation: 6,
	},
	fieldGroup: {
		marginBottom: 18,
	},
	label: {
		fontSize: 13,
		fontWeight: '600',
		color: Colors.textDark,
		marginBottom: 6,
		letterSpacing: 0.5,
	},
	inputWrapper: {
		flexDirection: 'row',
		alignItems: 'center',
		borderWidth: 1,
		borderColor: '#c6d8d1',
		borderRadius: 16,
		backgroundColor: '#ffffff',
		paddingHorizontal: 10,
	},
	inputError: {
		borderColor: Colors.bittersweet,
	},
	inputIcon: {
		marginRight: 6,
	},
	input: {
		flex: 1,
		paddingVertical: Platform.OS === 'ios' ? 12 : 8,
		fontSize: 15,
		color: Colors.textDark,
	},
	eyeButton: {
		padding: 4,
		borderRadius: 16,
	},
	errorText: {
		marginTop: 4,
		color: Colors.bittersweet,
		fontSize: 12,
	},
	forgotBtn: {
		alignSelf: 'flex-end',
		marginTop: -6,
		marginBottom: 18,
	},
	forgotText: {
		fontSize: 12,
		color: Colors.cabaret,
		fontWeight: '600',
	},
	loginButton: {
		backgroundColor: Colors.cabaret,
		paddingVertical: 16,
		borderRadius: 18,
		alignItems: 'center',
		justifyContent: 'center',
		marginBottom: 26,
	},
	loginText: {
		color: '#fff',
		fontSize: 16,
		fontWeight: '700',
		letterSpacing: 1,
	},
	dividerRow: {
		flexDirection: 'row',
		alignItems: 'center',
		marginBottom: 18,
	},
	divider: {
		flex: 1,
		height: 1,
		backgroundColor: '#d9e6e1',
	},
	dividerLabel: {
		fontSize: 11,
		textTransform: 'uppercase',
		marginHorizontal: 10,
		color: '#7a9188',
		fontWeight: '600',
		letterSpacing: 1,
	},
	socialRow: {
		flexDirection: 'row',
		justifyContent: 'space-between',
		marginBottom: 18,
	},
	socialButton: {
		flex: 1,
		marginHorizontal: 6,
		backgroundColor: '#ffffff',
		paddingVertical: 12,
		borderRadius: 14,
		alignItems: 'center',
		justifyContent: 'center',
		borderWidth: 1,
		borderColor: '#e2ece8',
	},
	signupRow: {
		flexDirection: 'row',
		justifyContent: 'center',
		alignItems: 'center',
		marginTop: 4,
	},
	signupText: {
		fontSize: 13,
		color: '#526a60',
	},
	signupLink: {
		fontSize: 13,
		fontWeight: '700',
		color: Colors.vistaBlue,
	},
});

