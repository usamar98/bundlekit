import { productWalkthrough } from "@/lib/marketing-media";
import styles from "./marketing-home.module.css";

export function ProductWalkthrough({ preload = "none" }: { preload?: "none" | "metadata" }) {
  const video = productWalkthrough;
  return <video className={styles.walkthroughVideo} width={1440} height={810} controls playsInline preload={preload}
    poster={video.poster} aria-label={video.title}>
    <source src={video.url} type="video/mp4" />
    <track src={video.captions} kind="captions" srcLang="en" label="English" />
    <a href={video.url}>Download the product walkthrough</a>
  </video>;
}
