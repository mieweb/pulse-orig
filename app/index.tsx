import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

// Simple UUID v4 validation (basic format check)
const isUUIDv4 = (uuid: string) => {
  const uuidv4Regex =
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  return uuidv4Regex.test(uuid);
};

export default function Index() {
  const params = useLocalSearchParams<{
    mode?: string;
    videoid?: string;
    server?: string;
    token?: string;
    serverNotSetupForUpload?: string;
  }>();
  const router = useRouter();
  const [hasRedirected, setHasRedirected] = useState(false);

  const hasValidVideoid = params.videoid && isUUIDv4(params.videoid);
  const serverNotSetupForUpload =
    params.serverNotSetupForUpload === "true" ||
    (params.mode === "upload" && params.server != null && !hasValidVideoid);

  // Debug logging for deeplink parameters
  console.log("🔗 Deeplink params:", params);

  // upload mode: hand off to the chooser (it decides camera vs existing draft)
  useEffect(() => {
    if (
      params.mode === "upload" &&
      hasValidVideoid &&
      params.server &&
      !hasRedirected
    ) {
      setHasRedirected(true);
      router.replace({
        pathname: "/upload-chooser",
        params: {
          videoid: params.videoid!,
          server: params.server,
          ...(params.token && { token: params.token }),
        },
      });
    }
  }, [
    params.mode,
    params.videoid,
    params.server,
    params.token,
    hasValidVideoid,
    router,
    hasRedirected,
  ]);

  // Server not set up for upload (e.g. upload QR with no videoid): show message here
  if (serverNotSetupForUpload) {
    return (
      <View style={styles.container}>
        <Text style={styles.title}>Server not set up for upload</Text>
        <Text style={styles.message}>
          Server is not properly set up for upload.
        </Text>
        <TouchableOpacity
          style={styles.button}
          onPress={() => router.replace("/(tabs)")}
          activeOpacity={0.8}
        >
          <Text style={styles.buttonText}>Go to home</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // Valid upload with videoid: show loading until redirect
  if (params.mode === "upload") {
    return (
      <View style={styles.container}>
        <ActivityIndicator size="large" color="#0a84ff" />
        <Text style={styles.text}>Opening...</Text>
      </View>
    );
  }

  // Default to tabs
  return <Redirect href="/(tabs)" />;
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#000",
    gap: 12,
    paddingHorizontal: 24,
  },
  title: {
    color: "#fff",
    fontSize: 20,
    fontWeight: "700",
    textAlign: "center",
  },
  message: {
    color: "rgba(255,255,255,0.8)",
    fontSize: 16,
    textAlign: "center",
  },
  text: {
    color: "#fff",
    fontSize: 16,
  },
  button: {
    marginTop: 16,
    backgroundColor: "#0a84ff",
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 10,
  },
  buttonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "600",
  },
});

