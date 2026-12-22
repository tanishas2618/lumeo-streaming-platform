import { RedirectIfAuthed } from "@/components/auth/RedirectIfAuthed";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <RedirectIfAuthed>{children}</RedirectIfAuthed>;
}
