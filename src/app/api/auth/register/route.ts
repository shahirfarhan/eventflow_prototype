import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { hash } from "bcryptjs";
import { z } from "zod";
import { sendVerificationFor } from "@/lib/verification-token";

const MALAYSIAN_STATES = [
  "Johor", "Kedah", "Kelantan", "Melaka", "Negeri Sembilan", "Pahang",
  "Perak", "Perlis", "Pulau Pinang", "Sabah", "Sarawak", "Selangor",
  "Terengganu", "Kuala Lumpur", "Labuan", "Putrajaya",
] as const;

const BUSINESS_TYPES = [
  "Photography", "Venues", "Food Catering", "Decorations & Venue Setup",
  "Entertainment", "Logistics", "Guest Management", "Attire & Styling",
] as const;

const registerSchema = z
  .object({
    email: z.string().trim().email(),
    password: z.string().min(6),
    name: z.string().min(2),
    role: z.enum(["ORGANIZER", "VENDOR"]),
    phoneNumber: z
      .string()
      .min(8)
      .regex(/^[0-9+\-\s()]+$/, "Invalid phone number"),
    location: z.enum(MALAYSIAN_STATES),
    description: z.string().optional(),
    category: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.role === "VENDOR") {
      if (!data.category || !BUSINESS_TYPES.includes(data.category as any)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["category"],
          message: "A valid business type is required",
        });
      }
      if (!data.description || data.description.trim().length < 20) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["description"],
          message: "Business description must be at least 20 characters",
        });
      }
    }
  });

/** The register form shows an "account already exists" box for this response. */
function emailTaken(verified: boolean) {
  return NextResponse.json(
    {
      error: "An account with this email already exists.",
      code: "EMAIL_TAKEN",
      verified,
    },
    { status: 409 }
  );
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      email,
      password,
      name,
      role,
      phoneNumber,
      location,
      description,
      category,
    } = registerSchema.parse(body);

    // Email already registered? (ignores upper/lower case, so Ali@x.com = ali@x.com)
    const existingUser = await prisma.user.findFirst({
      where: { email: { equals: email, mode: "insensitive" } },
      select: { emailVerified: true },
    });

    if (existingUser) {
      return emailTaken(Boolean(existingUser.emailVerified));
    }

    const passwordHash = await hash(password, 12);
    const isVendor = role === "VENDOR";

    const user = await prisma.user.create({
      data: {
        email,
        name,
        passwordHash,
        role,
        phoneNumber,
        location,
        // Vendors go into the admin approval queue; organizers don't need one
        vendorStatus: isVendor ? "PENDING" : null,
        ...(isVendor && {
          vendorProfile: {
            create: {
              businessName: name,
              description: description ?? null,
              category: category!,
              location,
              phoneNumber,
            },
          },
        }),
      },
    });

    // Send the verification email. If it fails, the account still exists —
    // the user can request a new email from the login page.
    let emailSent = true;
    try {
      await sendVerificationFor({ id: user.id, email: user.email, name: user.name });
    } catch (err) {
      emailSent = false;
      console.error("Failed to send verification email:", err);
    }

    return NextResponse.json(
      {
        message: isVendor
          ? "Application submitted for review"
          : "User created successfully",
        user: { id: user.id, email: user.email, role: user.role },
        pendingApproval: isVendor,
        needsVerification: true,
        emailSent,
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      // Return a readable message so the form's toast shows real text
      return NextResponse.json(
        { error: error.issues[0]?.message ?? "Invalid input", issues: error.issues },
        { status: 400 }
      );
    }
    // Two sign-ups with the same email at the same moment: the database's unique rule catches it
    if ((error as { code?: string } | null)?.code === "P2002") {
      return emailTaken(false);
    }
    console.error("Registration error:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    );
  }
}
