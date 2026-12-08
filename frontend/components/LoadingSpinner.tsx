import { useEffect, useRef } from "react";
import { Animated, Easing, Platform } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

// 피그마 Component/LoadingSpinner: 32x32, 회색 원 #E1E4E9 + 파란 1/4 호 #2761FF(끝 둥글게), 선 3.5. 계속 돈다.
export default function LoadingSpinner({ size = 32 }: { size?: number }) {
  const spin = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.timing(spin, { toValue: 1, duration: 800, easing: Easing.linear, useNativeDriver: Platform.OS !== "web" })
    );
    loop.start();
    return () => loop.stop();
  }, [spin]);

  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });

  return (
    <Animated.View style={{ width: size, height: size, transform: [{ rotate }] }}>
      <Svg width={size} height={size} viewBox="0 0 32 32" fill="none">
        <Circle cx={16} cy={16} r={13} stroke="#E1E4E9" strokeWidth={3.5} />
        <Path d="M16 3A13 13 0 0 1 29 16" stroke="#2761FF" strokeWidth={3.5} strokeLinecap="round" />
      </Svg>
    </Animated.View>
  );
}
