"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
export default function Live() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, 6000);
    return () => clearInterval(timer);
  }, [router]);
  return <small>Updates every six seconds while open</small>;
}
