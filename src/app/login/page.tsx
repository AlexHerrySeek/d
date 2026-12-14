import { BrandMark } from "@/components/public/BrandMark";
import { Card } from "@/components/ui/card";
import { LoginForm } from "@/components/public/LoginForm";

export const dynamic = "force-dynamic";

export default function LoginPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <div className="absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute -top-40 left-1/2 h-[420px] w-[700px] -translate-x-1/2 rounded-full bg-violet-600/20 blur-[120px]" />
        <div className="absolute bottom-0 right-0 h-[300px] w-[500px] rounded-full bg-cyan-500/10 blur-[120px]" />
      </div>
      <div className="w-full max-w-md">
        <div className="mb-8 flex items-center justify-center"><BrandMark /></div>
        <Card className="border-border/70 bg-card/80 p-8 shadow-glass backdrop-blur-xl">
          <div className="mb-6 text-center">
            <h1 className="text-2xl font-semibold tracking-tight">Administrator access</h1>
            <p className="mt-2 text-sm text-muted-foreground">Sign in to manage applications, keys, devices and checkpoints.</p>
          </div>
          <LoginForm />
        </Card>
        <p className="mt-6 text-center text-xs text-muted-foreground">Protected area · All administrative actions are audit-logged.</p>
      </div>
    </div>
  );
}
