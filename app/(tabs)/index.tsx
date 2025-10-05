import { MaterialIcons } from '@expo/vector-icons';
import { styles_home } from '@styles';
import { Link } from "expo-router";
import React, { useEffect, useRef } from 'react';
import { Animated, SafeAreaView, StatusBar, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

const vistaBlue = '#88D8B0';
const bittersweet = '#FF6E61';

export default function HomeScreen() {
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(30)).current;

  useEffect(() => {
    const introAnimation = Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1, 
        duration: 800,
        useNativeDriver: true,
      }),
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 800,
        useNativeDriver: true,
      }),
    ]);
    introAnimation.start();
  }, [fadeAnim, slideAnim]);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#F4F8F7" />
      
      <Animated.View 
        style={[
          styles.content,
          { 
            opacity: fadeAnim, 
            transform: [{ translateY: slideAnim }] 
          }
        ]}
      >
        <View style={styles.iconContainer}>
          <MaterialIcons name="local-florist" size={50} color={vistaBlue} />
        </View>

        <Text style={styles.title}>Welcome to Geoplan</Text>

        <Text style={styles.subtitle}>
          Your personal assistant for plant care and discovery.
        </Text>

        <TouchableOpacity 
          style={styles.button}
          activeOpacity={0.8}
        >
          <Link href="/login">
          <Text style={styles.buttonText}>Get Started</Text>
          </Link>
        </TouchableOpacity>
      </Animated.View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create(styles_home as any);