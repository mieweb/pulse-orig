import { CameraView } from "expo-camera";
import * as React from "react";
import { Animated, StyleSheet, TouchableOpacity, View } from "react-native";
import VideoConcatModule from "@/modules/video-concat";

interface RecordButtonProps {
  cameraRef: React.RefObject<CameraView | null>;
  maxDuration?: number;
  onRecordingStart?: (mode: "tap" | "hold", remainingTime: number) => void;
  onRecordingComplete?: (
    videoUri: string | null,
    mode: "tap" | "hold",
    recordedDurationSeconds: number,
  ) => void;
  onRecordingProgress?: (
    currentDuration: number,
    remainingTime: number,
  ) => void;
  holdDelay?: number;
  style?: any;
  totalDuration: number;
  usedDuration: number;
  // New props for screen-level touch coordination
  onButtonTouchStart?: () => void;
  onButtonTouchEnd?: () => void;
  screenTouchActive?: boolean;
}

export default function RecordButton({
  cameraRef,
  maxDuration = 180,
  onRecordingStart,
  onRecordingComplete,
  onRecordingProgress,
  holdDelay = 500,
  style,
  totalDuration,
  usedDuration,
  // New props for screen-level touch coordination
  onButtonTouchStart,
  onButtonTouchEnd,
  screenTouchActive = false,
}: RecordButtonProps) {
  const [isRecording, setIsRecording] = React.useState(false);
  const [recordingMode, setRecordingMode] = React.useState<
    "tap" | "hold" | null
  >(null);
  const [isHoldingForRecord, setIsHoldingForRecord] = React.useState(false);
  // Track if current recording session was initiated by this button
  const [buttonInitiatedRecording, setButtonInitiatedRecording] =
    React.useState(false);

  const scaleAnim = React.useRef(new Animated.Value(1)).current;
  const borderRadiusAnim = React.useRef(new Animated.Value(30)).current;
  const outerBorderScaleAnim = React.useRef(new Animated.Value(1)).current;
  const pulsingRef = React.useRef<Animated.CompositeAnimation | null>(null);
  const holdTimeoutRef = React.useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const pressStartTimeRef = React.useRef<number>(0);
  const recordingPromiseRef = React.useRef<Promise<any> | null>(null);
  const stopRequestedRef = React.useRef(false);
  const manuallyStoppedRef = React.useRef(false);
  const isHoldingRef = React.useRef(false);
  const buttonTouchActiveRef = React.useRef(false);

  const recordingStartTimeRef = React.useRef<number>(0);
  const progressIntervalRef = React.useRef<ReturnType<
    typeof setInterval
  > | null>(null);

  const remainingTime = totalDuration - usedDuration;
  const getVideoDuration = async (uri: string): Promise<number> => {
    try {
      const startTime = Date.now();
      const duration = await Promise.race([
        VideoConcatModule.getDuration(uri),
        new Promise<number>((_, reject) =>
          setTimeout(() => reject(new Error("Timeout")), 500),
        ),
      ]);
      const elapsed = Date.now() - startTime;
      console.log(
        `[RecordButton] Native duration: ${duration.toFixed(2)}s (${elapsed}ms)`,
      );
      return duration;
    } catch (error) {
      const fallbackDuration =
        (Date.now() - recordingStartTimeRef.current) / 1000;
      console.warn(
        `[RecordButton] Native duration failed, using timestamp: ${fallbackDuration.toFixed(2)}s`,
        error,
      );
      return fallbackDuration;
    }
  };

  React.useEffect(() => {
    // Stop hold recording when the screen touch ends after a button-initiated hold.
    if (
      isRecording &&
      recordingMode === "hold" &&
      buttonInitiatedRecording &&
      !buttonTouchActiveRef.current &&
      !screenTouchActive
    ) {
      stopRecording("screen-touch-ended");
      stopHoldVisualFeedback();
      setButtonInitiatedRecording(false);
    }
  }, [screenTouchActive, buttonInitiatedRecording, isRecording, recordingMode]); // eslint-disable-line react-hooks/exhaustive-deps

  const startRecording = (mode: "tap" | "hold") => {
    const camera = cameraRef.current;
    const canStart = !!camera && !isRecording && remainingTime > 0;
    if (!canStart) return;

    setIsRecording(true);
    setRecordingMode(mode);
    setButtonInitiatedRecording(true);
    stopRequestedRef.current = false;
    manuallyStoppedRef.current = false;
    recordingStartTimeRef.current = Date.now();

    const sessionMaxDuration = Math.min(maxDuration, remainingTime);
    onRecordingStart?.(mode, remainingTime);
    progressIntervalRef.current = setInterval(() => {
      const currentRecordingDuration =
        (Date.now() - recordingStartTimeRef.current) / 1000;
      const newRemainingTime = remainingTime - currentRecordingDuration;

      onRecordingProgress?.(
        currentRecordingDuration,
        Math.max(0, newRemainingTime),
      );

      if (newRemainingTime <= 0) {
        stopRecording("max-duration");
        if (mode === "hold") {
          stopHoldVisualFeedback();
        } else if (mode === "tap") {
          Animated.parallel([
            Animated.timing(scaleAnim, {
              toValue: 1,
              duration: 150,
              useNativeDriver: false,
            }),
            Animated.timing(borderRadiusAnim, {
              toValue: 30,
              duration: 150,
              useNativeDriver: false,
            }),
          ]).start();
        }
      }
    }, 100);

    if (mode === "tap") {
      Animated.sequence([
        Animated.delay(100),
        Animated.parallel([
          Animated.timing(scaleAnim, {
            toValue: 0.4,
            duration: 150,
            useNativeDriver: false,
          }),
          Animated.timing(borderRadiusAnim, {
            toValue: 8,
            duration: 150,
            useNativeDriver: false,
          }),
        ]),
      ]).start();
    }

    recordingPromiseRef.current = camera
      .recordAsync({ maxDuration: sessionMaxDuration })
      .then(async (video) => {
        let recordingDuration =
          (Date.now() - recordingStartTimeRef.current) / 1000;

        if (!manuallyStoppedRef.current && video?.uri) {
          console.log("[RecordButton] Recording saved:", video.uri);
          recordingDuration = await getVideoDuration(video.uri);
        }
        onRecordingComplete?.(video?.uri || null, mode, recordingDuration);
        return video;
      })
      .catch(async (error) => {
        const recordingDuration =
          (Date.now() - recordingStartTimeRef.current) / 1000;

        if (!error.message?.includes("stopped")) {
          console.log("[RecordButton] Recording failed");
        }
        onRecordingComplete?.(null, mode, recordingDuration);
        return null;
      })
      .finally(() => {
        if (progressIntervalRef.current) {
          clearInterval(progressIntervalRef.current);
          progressIntervalRef.current = null;
        }

        setIsRecording(false);
        setRecordingMode(null);
        setButtonInitiatedRecording(false);
        recordingPromiseRef.current = null;
        manuallyStoppedRef.current = false;
        buttonTouchActiveRef.current = false;
        stopRequestedRef.current = false;
        // Ensure hold visual feedback is stopped
        if (isHoldingForRecord) {
          stopHoldVisualFeedback();
        }
      });
  };

  const startHoldVisualFeedback = () => {
    setIsHoldingForRecord(true);
    isHoldingRef.current = true;

    const startPulsing = () => {
      pulsingRef.current = Animated.loop(
        Animated.sequence([
          Animated.timing(outerBorderScaleAnim, {
            toValue: 1.4,
            duration: 800,
            useNativeDriver: false,
          }),
          Animated.timing(outerBorderScaleAnim, {
            toValue: 1,
            duration: 800,
            useNativeDriver: false,
          }),
        ]),
      );
      pulsingRef.current.start();
    };
    startPulsing();
  };

  const stopHoldVisualFeedback = () => {
    setIsHoldingForRecord(false);
    isHoldingRef.current = false;

    if (pulsingRef.current) {
      pulsingRef.current.stop();
    }
    Animated.timing(outerBorderScaleAnim, {
      toValue: 1,
      duration: 200,
      useNativeDriver: false,
    }).start();
  };

  const stopRecording = async (reason?: string) => {
    const camera = cameraRef.current;
    const canStop = !!camera && isRecording;
    if (stopRequestedRef.current) {
      return;
    }
    if (!canStop) return;

    stopRequestedRef.current = true;
    manuallyStoppedRef.current = true;

    try {
      if (recordingPromiseRef.current) {
        camera.stopRecording();
        await recordingPromiseRef.current;
      }
    } catch {
      // Error handling in promise handlers
    }

    if (recordingMode === "tap") {
      Animated.parallel([
        Animated.timing(scaleAnim, {
          toValue: 1,
          duration: 150,
          useNativeDriver: false,
        }),
        Animated.timing(borderRadiusAnim, {
          toValue: 30,
          duration: 150,
          useNativeDriver: false,
        }),
      ]).start();
    }
  };

  const handleRecordPress = () => {
    const pressDuration = Date.now() - pressStartTimeRef.current;

    // Quick press = tap, longer press was hold operation
    if (pressDuration < 200) {
      if (isRecording) {
        stopRecording("tap-press");
      } else {
        startRecording("tap");
      }
    }
  };

  const handlePressIn = (event?: any) => {
    pressStartTimeRef.current = Date.now();
    buttonTouchActiveRef.current = true;

    // Notify parent that button touch started
    onButtonTouchStart?.();

    if (!isRecording && !isHoldingForRecord) {
      startHoldVisualFeedback();

      holdTimeoutRef.current = setTimeout(() => {
        if (isHoldingRef.current && buttonTouchActiveRef.current) {
          startRecording("hold");
        }
      }, holdDelay);
    }
  };

  const handlePressOut = () => {
    buttonTouchActiveRef.current = false;

    onButtonTouchEnd?.();

    if (holdTimeoutRef.current) {
      clearTimeout(holdTimeoutRef.current);
      holdTimeoutRef.current = null;
    }

    if (isRecording && recordingMode === "hold") {
      const dragToZoomActive = screenTouchActive;

      if (!dragToZoomActive) {
        stopRecording("hold-ended");
        stopHoldVisualFeedback();
        setButtonInitiatedRecording(false);
      } else {
        // Finger moved to screen - continue recording during drag-to-zoom
      }
    } else if (isHoldingForRecord) {
      stopHoldVisualFeedback();
    }
  };

  const handleTouchEnd = () => {
    if (buttonTouchActiveRef.current) {
      setTimeout(() => {
        if (buttonTouchActiveRef.current) {
          handlePressOut();
        }
      }, 10);
    }
  };

  return (
    <View style={[styles.buttonContainer, style]}>
      {/* Pulsing outer border for hold mode */}
      <Animated.View
        style={[
          styles.outerBorder,
          (isRecording || isHoldingForRecord) && styles.outerBorderActive,
          {
            transform: [{ scale: outerBorderScaleAnim }],
          },
        ]}
      />

      {/* Semi-transparent background that pulses during hold mode */}
      <Animated.View
        style={[
          styles.recordButton,
          {
            transform: [{ scale: outerBorderScaleAnim }],
          },
        ]}
      />

      {/* Static center button with tap animation only */}
      <View style={styles.touchableArea} onTouchEnd={handleTouchEnd}>
        <TouchableOpacity
          onPress={handleRecordPress}
          onPressIn={handlePressIn}
          onPressOut={handlePressOut}
          activeOpacity={0.8}
        >
          <Animated.View
            style={[
              styles.innerButton,
              {
                transform: [{ scale: scaleAnim }],
                borderRadius: borderRadiusAnim,
                backgroundColor: "#ff0000",
              },
            ]}
          />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  buttonContainer: {
    position: "absolute",
    bottom: 60,
    left: 0,
    right: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  outerBorder: {
    position: "absolute",
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 4,
    borderColor: "#ffffff",
    backgroundColor: "transparent",
  },
  outerBorderActive: {
    borderColor: "#ff0000",
  },
  recordButton: {
    position: "absolute",
    width: 76,
    height: 76,
    borderRadius: 38,
    backgroundColor: "rgba(17, 17, 17, 0.5)",
  },
  touchableArea: {
    position: "absolute",
    width: 76,
    height: 76,
    justifyContent: "center",
    alignItems: "center",
  },
  innerButton: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: "#ff0000",
    justifyContent: "center",
    alignItems: "center",
  },
});
