import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import splash from "@/assets/splash.png.asset.json";

export function Splash({ children }: { children: React.ReactNode }) {
  const [show, setShow] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setShow(false), 3000);
    return () => clearTimeout(t);
  }, []);
  return (
    <>
      {children}
      {show && (
        <div
          className="fixed inset-0 z-[9999] flex items-end justify-center pb-24"
          style={{
            backgroundImage: `url(${splash.url})`,
            backgroundSize: "cover",
            backgroundPosition: "center",
          }}
        >
          <div className="relative h-10 w-10">
            <div
              className="h-full w-full animate-spin rounded-full"
              style={{
                background: "conic-gradient(from 0deg, transparent 0%, #c084fc 40%, #7c3aed 80%, #4c1d95 100%)",
                mask: "radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px))",
                WebkitMask: "radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px))",
              }}
            />
          </div>
        </div>
      )}
    </>
  );
}
