import { Redirect, useLocalSearchParams } from "expo-router";
import { useMemo, useState } from "react";
import { View } from "react-native";

import { ArticleStudio } from "@/components/publish/ArticleStudio";
import { resolveVideo, type VideoChoice } from "@/src/montage/choice";
import type { LocalSoundtrackClip } from "@/src/soundtrack";
import type { VideoMixSettings } from "@/src/video-mix";

/**
 * Preview plein écran du studio « Publier un article » (sans auth, __DEV__ only).
 * Ouvre /ui-preview-article-studio pour valider le chrome Stories.
 * `?images=url1,url2` : photos ou vidéos déjà posées (modèles vidéo, mixage musique).
 */
export default function UiPreviewArticleStudio() {
  const params = useLocalSearchParams<{ images?: string }>();
  const [images, setImages] = useState<string[]>(() =>
    (params.images ?? "").split(",").map((url) => url.trim()).filter(Boolean).slice(0, 12),
  );
  const [soundtrackId, setSoundtrackId] = useState<string | null>(null);
  const [soundtrackStartMs, setSoundtrackStartMs] = useState(0);
  const [localClip, setLocalClip] = useState<LocalSoundtrackClip | null>(null);
  const [imageMotions, setImageMotions] = useState<string[]>([]);
  const [videoChoice, setVideoChoice] = useState<VideoChoice | null>(null);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [videoMix, setVideoMix] = useState<VideoMixSettings | null>(null);
  const video = useMemo(() => resolveVideo(videoChoice, images), [images, videoChoice]);

  if (!__DEV__) return <Redirect href="/" />;

  return (
    <View style={{ flex: 1, backgroundColor: "#000" }}>
      <ArticleStudio
        shops={[
          {
            id: "preview-shop",
            name: "Kuetu Shop Preview",
            currency: "USD",
            logoUrl: null,
          },
        ]}
        shopId="preview-shop"
        onShopId={() => undefined}
        images={images}
        onImages={setImages}
        soundtrackId={soundtrackId}
        onSoundtrackId={setSoundtrackId}
        soundtrackStartMs={soundtrackStartMs}
        onSoundtrackStartMs={setSoundtrackStartMs}
        localClip={localClip}
        onLocalClip={setLocalClip}
        imageMotions={imageMotions}
        onImageMotions={setImageMotions}
        video={video}
        videoChoice={videoChoice}
        onVideoChoice={setVideoChoice}
        mediaBusy={mediaBusy}
        setMediaBusy={setMediaBusy}
        videoMix={videoMix}
        onVideoMix={setVideoMix}
        onBack={() => undefined}
        onNext={() => undefined}
        onStory={() => undefined}
      />
    </View>
  );
}
