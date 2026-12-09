"use client";

import { useState, useEffect, useRef } from "react";
import Image from "next/image";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import { Camera, Save, Loader2 } from "lucide-react";

export default function ProfileSettingsPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);

  const [bio, setBio] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [image, setImage] = useState<string | null>(null);
  const [emailVerified, setEmailVerified] = useState(true);
  const [emailNotifications, setEmailNotifications] = useState(true);
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");

  // Fill in the email and photo from the session when it loads. Compare values, not the
  // session object: NextAuth re-fetches it on every tab focus, which must not wipe edits.
  const sessionUser = status === "authenticated" ? session?.user : undefined;
  const sessionEmail = sessionUser?.email ?? "";
  const sessionImage = sessionUser?.image ?? null;
  const [filledFrom, setFilledFrom] = useState<{ email: string; image: string | null } | null>(null);
  if (sessionUser && (filledFrom?.email !== sessionEmail || filledFrom?.image !== sessionImage)) {
    setFilledFrom({ email: sessionEmail, image: sessionImage });
    setEmail(sessionEmail);
    setImage(sessionImage);
  }

  useEffect(() => {
    if (status === "unauthenticated") router.push("/auth/signin");
  }, [status, router]);

  useEffect(() => {
    async function loadProfile() {
      const res = await fetch("/api/profile");
      if (res.ok) {
        const data = await res.json();
        setBio(data.about ?? "");
        setPhone(data.phone ?? "");
        if (data.image) setImage(data.image);
        if (data.email) setEmail(data.email);
        setEmailVerified(!!data.emailVerified);
        setEmailNotifications(data.emailNotifications ?? true);
      }
    }
    if (status === "authenticated") loadProfile();
  }, [status]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    const res = await fetch("/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ about: bio, phone, email, image, emailNotifications }),
    });
    setSaving(false);
    if (res.ok) {
      const d = await res.json();
      if (d.emailChanged) {
        setEmailVerified(false);
        setNotice(`Un lien de confirmation a été envoyé à ${email}.`);
      }
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } else {
      const d = await res.json();
      setError(d.error ?? "Erreur lors de la sauvegarde.");
    }
  }

  function handleImageChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => setImage(ev.target?.result as string);
    reader.readAsDataURL(file);
  }

  if (status === "loading") return null;

  return (
    <div className="max-w-2xl mx-auto px-4 py-10">
      <div className="mb-8">
        <h1 className="text-2xl font-semibold text-ink">Mon profil</h1>
        <p className="text-ink-soft text-sm mt-1">Vos informations visibles par les autres membres.</p>
      </div>

      <form onSubmit={handleSave} className="space-y-6">
        {/* Photo */}
        <div className="bg-white rounded-2xl ring-1 ring-line-soft p-6">
          <h2 className="text-sm font-semibold text-ink mb-4">Photo de profil</h2>
          <div className="flex items-center gap-6">
            <div className="relative">
              {image ? (
                <Image src={image} alt="Photo de profil" width={80} height={80} className="w-20 h-20 rounded-full object-cover ring-2 ring-line-soft" />
              ) : (
                <div className="w-20 h-20 rounded-full bg-brand-100 flex items-center justify-center text-brand-600 text-2xl font-bold ring-2 ring-line-soft">
                  {session?.user?.name?.charAt(0)?.toUpperCase() ?? "?"}
                </div>
              )}
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="absolute bottom-0 right-0 w-7 h-7 bg-white rounded-full border border-line-soft flex items-center justify-center shadow-sm hover:bg-cloud transition-colors"
                aria-label="Changer la photo"
              >
                <Camera className="w-3.5 h-3.5 text-ink-soft" />
              </button>
            </div>
            <div>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="text-sm font-medium text-brand-600 hover:underline"
              >
                Changer la photo
              </button>
              <p className="text-xs text-ink-soft mt-1">JPG, PNG, WEBP — 5 Mo max.</p>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleImageChange}
            />
          </div>
        </div>

        {/* Bio */}
        <div className="bg-white rounded-2xl ring-1 ring-line-soft p-6">
          <h2 className="text-sm font-semibold text-ink mb-4">À propos de vous</h2>
          <div>
            <label className="block text-xs text-ink-soft mb-2">
              Courte description <span className="text-ink-soft">({bio.length}/300)</span>
            </label>
            <textarea
              value={bio}
              onChange={(e) => setBio(e.target.value.slice(0, 300))}
              rows={4}
              maxLength={300}
              placeholder="Présentez-vous brièvement : votre université, vos centres d'intérêt, vos attentes..."
              className="w-full px-4 py-3 text-sm rounded-xl border border-line-soft bg-cloud focus:bg-white focus:ring-2 focus:ring-brand-200 focus:outline-none resize-none transition"
            />
          </div>
        </div>

        {/* Contact */}
        <div className="bg-white rounded-2xl ring-1 ring-line-soft p-6 space-y-5">
          <h2 className="text-sm font-semibold text-ink">Informations de contact</h2>
          <div>
            <label className="block text-xs text-ink-soft mb-2">Adresse email <span className="text-danger">*</span></label>
            <input
              type="email"
              aria-describedby={notice || !emailVerified ? "email-status" : undefined}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className="w-full px-4 py-2.5 text-sm rounded-xl border border-line-soft bg-cloud focus:bg-white focus:ring-2 focus:ring-brand-200 focus:outline-none transition"
            />
            {notice ? (
              <p id="email-status" role="status" className="text-xs text-mint mt-1">{notice}</p>
            ) : !emailVerified ? (
              <p id="email-status" className="text-xs text-warning mt-1">
                Adresse non confirmée — cliquez sur le lien reçu par email ou renvoyez-le depuis votre tableau de bord.
              </p>
            ) : null}
          </div>
          <div>
            <label className="block text-xs text-ink-soft mb-2">Numéro de téléphone <span className="text-ink-soft">(facultatif)</span></label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+212 6XX XXX XXX"
              className="w-full px-4 py-2.5 text-sm rounded-xl border border-line-soft bg-cloud focus:bg-white focus:ring-2 focus:ring-brand-200 focus:outline-none transition"
            />
          </div>
        </div>

        {/* Email notifications */}
        <div className="bg-white rounded-2xl ring-1 ring-line-soft p-6">
          <h2 className="text-sm font-semibold text-ink mb-4">Notifications par email</h2>
          <label className="flex items-center justify-between gap-3 cursor-pointer">
            <span>
              <span className="block text-xs font-semibold text-ink">Activité de mon compte</span>
              <span className="block text-xs text-ink-soft mt-1">
                Nouveaux messages, demandes de location, visites et validation de vos annonces.
              </span>
            </span>
            <input
              type="checkbox"
              checked={emailNotifications}
              onChange={(e) => setEmailNotifications(e.target.checked)}
              className="w-5 h-5 accent-brand-600 shrink-0"
            />
          </label>
          <p className="text-xs text-ink-soft mt-4">
            Les emails liés à la sécurité de votre compte (confirmation d&apos;adresse) sont toujours envoyés.
          </p>
        </div>

        {error && <p className="text-danger text-sm text-center">{error}</p>}

        <button
          type="submit"
          disabled={saving}
          className="w-full flex items-center justify-center gap-2 py-3 brand-gradient text-white text-sm font-semibold rounded-xl hover:shadow-md transition-shadow disabled:opacity-50"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
          {saving ? "Enregistrement..." : saved ? "Profil sauvegardé !" : "Enregistrer le profil"}
        </button>
      </form>
    </div>
  );
}
