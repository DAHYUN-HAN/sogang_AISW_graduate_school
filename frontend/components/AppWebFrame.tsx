import { type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

export const APP_WEB_FRAME_WIDTH = 405;

export const appWebFrameStyles = StyleSheet.create({
  viewport: {
    alignItems: "center",
    backgroundColor: "#ECEFF5",
  },
  surface: {
    flex: 1,
    width: "100%",
    backgroundColor: "#FFFFFF",
  },
  frame: {
    maxWidth: APP_WEB_FRAME_WIDTH,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderColor: "#E1E4E9",
  },
  embedded: {
    flex: 1,
    minHeight: 0,
  },
});

export default function AppWebFrame({ children, testID }: { children: ReactNode; testID: string }) {
  return (
    <View style={[appWebFrameStyles.embedded, appWebFrameStyles.viewport]}>
      <View testID={testID} style={[appWebFrameStyles.embedded, appWebFrameStyles.surface, appWebFrameStyles.frame]}>
        {children}
      </View>
    </View>
  );
}
