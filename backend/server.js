require("dotenv").config();

const express = require("express");
const cors = require("cors");
const Stripe = require("stripe");

const app = express();
const stripe = Stripe(process.env.STRIPE_SECRET_KEY);

app.use(cors());
app.use(express.json());

// health check
app.get("/", (req, res) => res.send("Backend OK ✅"));

// Create a Stripe Checkout Session
app.post("/create-checkout-session", async (req, res) => {
  try {
    const { items } = req.body;

    // items format expected:
    // [{ name, price, qty, image, size }]
    const line_items = (items || []).map((p) => ({
      quantity: p.qty || 1,
      price_data: {
        currency: "usd",
        unit_amount: Math.round(Number(p.price) * 100), // dollars -> cents
        product_data: {
          name: p.name || "Product",
          images: p.image ? [p.image] : [],
          description: p.size ? `Size: ${p.size}` : undefined,
        },
      },
    }));

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      line_items,
      success_url: "http://127.0.0.1:5500/thankyou.html",
      cancel_url: "http://127.0.0.1:5500/checkout.html",
    });

    res.json({ url: session.url });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err.message });
  }
});

app.listen(process.env.PORT || 4242, () => {
  console.log(`✅ Server running on http://localhost:${process.env.PORT || 4242}`);
});
