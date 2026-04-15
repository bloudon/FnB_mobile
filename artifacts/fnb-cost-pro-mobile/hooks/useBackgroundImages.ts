import { useEffect, useState } from "react";

const BG_IMAGES_URL = "https://app.fnbcostpro.com/api/mobile/background-images";

export interface BackgroundImage {
  id: string;
  url: string;
  label: string;
}

export function useBackgroundImages() {
  const [images, setImages] = useState<BackgroundImage[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    fetch(BG_IMAGES_URL)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: unknown) => {
        if (!mounted) return;
        if (
          data &&
          typeof data === "object" &&
          "images" in data &&
          Array.isArray((data as { images: unknown }).images)
        ) {
          setImages((data as { images: BackgroundImage[] }).images);
        }
      })
      .catch(() => {
        // silent failure — no backgrounds, solid fallback shows
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, []);

  return { images, isLoading };
}
