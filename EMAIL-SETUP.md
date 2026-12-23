# Email notifications: one-time setup

The portal emails clients, employees and you when something reaches their portal (weekly reports, progress
billings, payment requests, schedules). Emails are sent from your Gmail, **ldmengineeringdesign@gmail.com**.

Do these steps once. They take about 10 minutes.

## 1. Run the database update

In Supabase: **SQL Editor → New query**, paste the whole of `supabase/update-026.sql`, then click **Run**.
(Skip this if you already ran it.)

## 2. Make a Google app password

Gmail needs a separate "app password" for the portal. Your normal Gmail password is never used.

1. Sign in to Google as **ldmengineeringdesign@gmail.com**.
2. Open **https://myaccount.google.com/security** and make sure **2-Step Verification** is **On**.
   (App passwords only appear once 2-Step Verification is on.)
3. Open **https://myaccount.google.com/apppasswords**.
4. Type the name **LDM Portal** and click **Create**.
5. Google shows a 16-letter password, like `abcd efgh ijkl mnop`. **Copy it.** You'll need it in step 4.

## 3. Add the email function in Supabase

1. In Supabase, open **Edge Functions** in the left menu.
2. Click **Deploy a new function**, then **Via Editor**.
3. Name the function exactly: **notify**
4. Delete the sample code, then paste the whole of `supabase/functions/notify/index.ts`.
5. Click **Deploy function**.
6. When it's deployed, open the function's **Details** (or **Settings**) and turn **off** the option
   **Enforce JWT Verification** (or "Verify JWT"), then save.
   The function checks its own key, and the "Stop these emails" link in each email needs this off.

## 4. Give the function your Gmail details

1. In Supabase, open **Edge Functions → Secrets** (in some versions: **Project Settings → Edge Functions → Secrets**).
2. Add these three secrets, one by one (name on the left, value on the right):

   | Name | Value |
   |---|---|
   | `GMAIL_USER` | `ldmengineeringdesign@gmail.com` |
   | `GMAIL_APP_PASSWORD` | the 16-letter app password from step 2 |
   | `PORTAL_URL` | `https://ldmconstruction.github.io/ldm-portal/` |

3. Click **Save**.

## 5. Switch it on and test

1. Open the portal and go to **Team & Access**. Scroll to **Email notifications**.
   Opening this page once tells the database where the email function is.
2. Click **Send me a test email**. Check your inbox (and the Spam folder the first time).
3. Use the checkboxes there to switch each kind of email on or off.

## Good to know

- Gmail allows about 500 emails a day from one account, which is far more than the portal sends.
- Each email has a short message and an **Open in portal** button. It never includes amounts or attachments.
- Anyone can stop the emails with the **Stop these emails** link at the bottom of each one.
- If you ever change your Google password, the app password keeps working. If you delete the app password,
  make a new one and update `GMAIL_APP_PASSWORD` in Supabase.
- If an email can't be sent, the portal still saves everything as usual. Emails are only a heads-up.
