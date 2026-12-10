"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import { ArrowLeft, Building, Check, GraduationCap, Loader2 } from "lucide-react";
import { registerUser } from "@/lib/actions/user";

type Role = "STUDENT" | "HOST";
type Step = 1 | 2 | 3 | 4;

const ROLES: { id: Role; label: string; text: string; icon: LucideIcon }[] = [
  {
    id: "STUDENT",
    label: "Je cherche un logement",
    text: "Je suis étudiant et je cherche une chambre, un studio ou un appartement.",
    icon: GraduationCap,
  },
  {
    id: "HOST",
    label: "Je propose un logement",
    text: "Je loue une chambre ou un appartement, ou je libère la mienne.",
    icon: Building,
  },
];

const slide = {
  initial: { opacity: 0, x: 20 },
  animate: { opacity: 1, x: 0 },
  exit: { opacity: 0, x: -20 },
};

export default function SignUpWizard() {
  const [step, setStep] = useState<Step>(1);
  const [role, setRole] = useState<Role | null>(null);
  const [formData, setFormData] = useState({ name: "", email: "", password: "", phone: "", university: "", profession: "" });
  const [safety, setSafety] = useState({ rentedBefore: false, parentVisits: true, livesOnsite: false });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Each new step's heading takes focus, so keyboard and screen-reader users start at the top of it.
  const focusOnMount = useCallback((el: HTMLHeadingElement | null) => el?.focus(), []);

  const onField = (e: React.ChangeEvent<HTMLInputElement>) => setFormData((p) => ({ ...p, [e.target.name]: e.target.value }));
  const onToggle = (key: keyof typeof safety) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setSafety((p) => ({ ...p, [key]: e.target.checked }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!role) return;
    setLoading(true);
    setError("");
    const res = await registerUser({ ...formData, role, safetyAnswers: safety });
    setLoading(false);
    if (res.error) setError(res.error);
    else setStep(4);
  };

  const back = (to: Step) => (
    <button type="button" onClick={() => setStep(to)} className="mb-6 inline-flex items-center gap-1.5 text-[15px] text-ink-soft hover:text-ink">
      <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Retour
    </button>
  );

  return (
    <MotionConfig reducedMotion="user">
      {step < 4 && (
        <div className="mb-8">
          <p className="text-xs uppercase tracking-[0.08em] text-ink-soft">Étape {step} sur 3</p>
          <div className="mt-2 grid grid-cols-3 gap-2" aria-hidden="true">
            {[1, 2, 3].map((s) => (
              <div key={s} className={`h-1 rounded-full ${s <= step ? "bg-ink" : "bg-line-soft"}`} />
            ))}
          </div>
        </div>
      )}

      <AnimatePresence mode="wait">
        {step === 1 && (
          <motion.div key="step1" {...slide}>
            <h1 className="display-3">Bienvenue sur Bayt-Talib</h1>
            <p className="mb-8 mt-2 text-[15px] text-ink-soft">Pour commencer, dites-nous ce qui vous amène.</p>

            <div className="mb-8 grid gap-3">
              {ROLES.map(({ id, label, text, icon: Icon }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setRole(id)}
                  aria-pressed={role === id}
                  className={`flex items-center gap-4 rounded-2xl border p-5 text-left transition-colors ${
                    role === id ? "border-ink bg-cloud ring-1 ring-ink" : "border-line hover:border-ink"
                  }`}
                >
                  <span className={`icon-disc ${role === id ? "bg-rose" : ""}`}>
                    <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
                  </span>
                  <span>
                    <span className="block text-[17px] font-medium">{label}</span>
                    <span className="mt-0.5 block text-sm text-ink-soft">{text}</span>
                  </span>
                </button>
              ))}
            </div>

            <button type="button" disabled={!role} onClick={() => setStep(2)} className="btn btn-primary btn-lg h-14 w-full text-base disabled:opacity-50">
              Continuer
            </button>
          </motion.div>
        )}

        {step === 2 && (
          <motion.div key="step2" {...slide}>
            {back(1)}
            <h1 ref={focusOnMount} tabIndex={-1} className="display-3 outline-none">
              Vos informations
            </h1>
            <p className="mb-8 mt-2 text-[15px] text-ink-soft">Elles servent à créer votre compte et à instaurer la confiance.</p>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setStep(3);
              }}
              className="space-y-5"
            >
              <div>
                <label htmlFor="signup-name" className="field-label">
                  Nom complet
                </label>
                <input id="signup-name" name="name" required minLength={2} value={formData.name} onChange={onField} className="field" autoComplete="name" />
              </div>
              <div>
                <label htmlFor="signup-email" className="field-label">
                  Adresse email
                </label>
                <input
                  id="signup-email"
                  name="email"
                  type="email"
                  required
                  value={formData.email}
                  onChange={onField}
                  placeholder="vous@exemple.com"
                  className="field"
                  autoComplete="email"
                />
              </div>
              <div>
                <label htmlFor="signup-phone" className="field-label">
                  Téléphone <span className="normal-case tracking-normal text-ink-soft">(facultatif)</span>
                </label>
                <input
                  id="signup-phone"
                  name="phone"
                  type="tel"
                  value={formData.phone}
                  onChange={onField}
                  placeholder="+212 6…"
                  className="field"
                  autoComplete="tel"
                />
              </div>
              <div>
                <label htmlFor="signup-password" className="field-label">
                  Mot de passe
                </label>
                <input
                  id="signup-password"
                  name="password"
                  type="password"
                  required
                  minLength={8}
                  value={formData.password}
                  onChange={onField}
                  className="field"
                  autoComplete="new-password"
                  aria-describedby="signup-password-hint"
                />
                <p id="signup-password-hint" className="mt-1.5 text-xs text-ink-soft">
                  8 caractères minimum.
                </p>
              </div>
              <button type="submit" className="btn btn-primary btn-lg h-14 w-full text-base">
                Continuer
              </button>
            </form>
          </motion.div>
        )}

        {step === 3 && (
          <motion.div key="step3" {...slide}>
            {back(2)}
            <h1 ref={focusOnMount} tabIndex={-1} className="display-3 outline-none">
              Confiance et sécurité
            </h1>
            <p className="mb-8 mt-2 text-[15px] text-ink-soft">Quelques précisions pour une communauté sûre.</p>

            <form onSubmit={handleSubmit} className="space-y-5">
              {role === "HOST" ? (
                <>
                  <div>
                    <label htmlFor="signup-experience" className="field-label">
                      Votre expérience d&apos;hôte <span className="normal-case tracking-normal text-ink-soft">(facultatif)</span>
                    </label>
                    <input
                      id="signup-experience"
                      name="profession"
                      value={formData.profession}
                      onChange={onField}
                      placeholder="Ex. : 2 ans, première location…"
                      className="field"
                    />
                  </div>
                  <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line-soft p-4">
                    <input type="checkbox" checked={safety.livesOnsite} onChange={onToggle("livesOnsite")} className="mt-0.5 h-5 w-5 shrink-0 accent-terracotta" />
                    <span className="text-[15px]">J&apos;habite sur place ou à proximité, pour les urgences.</span>
                  </label>
                </>
              ) : (
                <>
                  <div>
                    <label htmlFor="signup-university" className="field-label">
                      Université ou école <span className="normal-case tracking-normal text-ink-soft">(facultatif)</span>
                    </label>
                    <input
                      id="signup-university"
                      name="university"
                      value={formData.university}
                      onChange={onField}
                      placeholder="Ex. : UM5, UIR, UM6P…"
                      className="field"
                    />
                  </div>
                  <div>
                    <label htmlFor="signup-studies" className="field-label">
                      Filière et niveau <span className="normal-case tracking-normal text-ink-soft">(facultatif)</span>
                    </label>
                    <input
                      id="signup-studies"
                      name="profession"
                      value={formData.profession}
                      onChange={onField}
                      placeholder="Ex. : licence 2 en économie"
                      className="field"
                    />
                  </div>
                </>
              )}

              <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line-soft p-4">
                <input type="checkbox" checked={safety.parentVisits} onChange={onToggle("parentVisits")} className="mt-0.5 h-5 w-5 shrink-0 accent-terracotta" />
                <span>
                  <span className="block text-[15px]">Coordonnées d&apos;un tuteur</span>
                  <span className="mt-0.5 block text-sm text-ink-soft">J&apos;accepte de fournir les coordonnées d&apos;un tuteur si on me les demande.</span>
                </span>
              </label>

              {error && (
                <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-center text-sm text-danger">
                  {error}
                </p>
              )}

              <button type="submit" disabled={loading} className="btn btn-primary btn-lg h-14 w-full text-base disabled:opacity-60">
                {loading && <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />}
                {loading ? "Création du compte…" : "Créer mon compte"}
              </button>
            </form>
          </motion.div>
        )}

        {step === 4 && (
          <motion.div key="step4" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} className="py-4 text-center">
            <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-mint-50 text-mint">
              <Check className="h-8 w-8" aria-hidden="true" />
            </span>
            <h1 ref={focusOnMount} tabIndex={-1} className="display-3 mt-6 outline-none">
              Votre compte est créé
            </h1>
            <p className="mt-3 text-[15px] text-ink-soft">
              Bienvenue sur Bayt-Talib ! Un lien de confirmation a été envoyé à{" "}
              <strong className="break-all">{formData.email}</strong>.
            </p>
            <p className="mt-3 text-sm text-ink-soft">
              {role === "HOST"
                ? "Vous pouvez vous connecter dès maintenant. Confirmez votre adresse email pour publier votre première annonce. Pensez à vérifier vos spams : si notre email s'y trouve, indiquez qu'il ne s'agit pas d'un spam pour bien recevoir les suivants."
                : "Vous pouvez vous connecter dès maintenant pour commencer vos recherches. Confirmez votre adresse email pour contacter des hôtes et envoyer des demandes. Pensez à vérifier vos spams : si notre email s'y trouve, indiquez qu'il ne s'agit pas d'un spam pour bien recevoir les suivants."}
            </p>
            <Link
              href={role === "HOST" ? "/auth/signin?callbackUrl=/publish" : "/auth/signin"}
              className="btn btn-primary btn-lg mt-8 h-14 w-full text-base"
            >
              Se connecter
            </Link>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
