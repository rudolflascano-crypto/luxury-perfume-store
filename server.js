// server.js
import express from "express";
import cors from "cors";
import Stripe from "stripe";

const app = express();
app.use(cors());
app.use(express.json());

// IMPORTANT: put your Stripe SECRET key here (from Stripe dashboard)
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY);

// helper: convert dollars to cents
const toCents = (n) => Math.round(Number(n) * 100);

app.post("/create-checkout-session", async (req, res) => {
  try{
    const { items, customer, shipping } = req.body;

    // Build Stripe line_items from your cart
    const line_items = items.map(it => ({
      quantity: it.qty || 1,
      price_data: {
        currency: "usd",
        unit_amount: toCents(it.price),
        product_data: {
          name: it.name,
          images: it.img ? [] : [], // (optional) Stripe needs absolute URLs for images
        }
      }
    }));

    // shipping logic (same as your front-end)
    const subtotal = items.reduce((a,x)=>a + (x.price*(x.qty||1)), 0);
    const SHIPPING_COST = (subtotal >= 60) ? 0 : 5.99;

    if(SHIPPING_COST > 0){
      line_items.push({
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: toCents(SHIPPING_COST),
          product_data: { name: "Shipping" }
        }
      });
    }

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      line_items,
      success_url: "http://localhost:5500/thankyou.html",
      cancel_url: "http://localhost:5500/checkout.html",
      customer_email: customer?.email || undefined
    });

    res.json({ url: session.url });
  } catch(err){
    res.status(500).json({ error: err.message });
  }
});

app.listen(4242, () => console.log("Server running on http://localhost:4242"));
