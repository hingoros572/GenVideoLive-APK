import React from "react";
import { VideoView, useVideoPlayer } from "expo-video";

// TextureView is used on Android instead of the opaque SurfaceView so alpha
// pixels in supported transparent video assets can composite over the LIVE UI.
export default function GiftAnimationVideo({
  source,
  shouldPlay = true,
  isLooping = false,
  isMuted = true,
  volume = 1,
  style,
}) {
  const player = useVideoPlayer(source, instance => {
    instance.loop = Boolean(isLooping);
    instance.muted = Boolean(isMuted);
    instance.volume = Number(volume);
    if (shouldPlay) instance.play();
  });

  return (
    <VideoView
      player={player}
      style={[{ backgroundColor: "transparent" }, style]}
      contentFit="contain"
      nativeControls={false}
      surfaceType="textureView"
    />
  );
}
