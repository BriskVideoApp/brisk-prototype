import type { Metadata } from "next";
import { GuestEditReview } from "@/components/video-review/GuestEditReview";

export const metadata: Metadata = {
  title: "Video review · Brisk",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function SharedEditReviewPage() {
  return <GuestEditReview />;
}
