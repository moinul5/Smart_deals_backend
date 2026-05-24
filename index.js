const express = require("express");
const cors = require("cors");
const jwt = require("jsonwebtoken");
require("dotenv").config();
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");
const app = express();
const admin = require("firebase-admin");
const port = process.env.PORT || 3000;

//firebase

const serviceAccount = require("./smart-dealsfirebase-adminsdk.json");

admin.initializeApp({
  credential: admin.credential.cert(serviceAccount),
});

//middle ware
app.use(cors());
app.use(express.json());

const verifyFireBaseToken = async (req, res, next) => {
  if (!req.headers.authorization)
    return res.status(401).send({ message: "unauthorized access" });
  const authToken = req.headers.authorization.split(" ")[1];
  if (!authToken)
    return res.status(401).send({ message: "unauthorized access" });

  //verify token using firebase

  try {
    const userInfo = await admin.auth().verifyIdToken(authToken);
    req.token_email = userInfo.email;
    next();
  } catch {
    return res.status(401).send({ message: "unauthorized access" });
  }
};

// verify with jwt
const verifyJwtToken = (req, res, next) => {
  const token = req.headers.authorization.split(" ")[1];
  if (!token) return res.status(401).send({ message: "unauthorized access" });
  try {
    jwt.verify(token, process.env.JWT_SECRET,  function(err, decoded){
      if(err) return res.status(401).send({ message: "unauthorized access" });
      if(decoded){
        req.token_email = decoded.email;
        next()
      }
    })
  } catch {
    return res.status(401).send({ message: "unauthorized access" });
  }
};

const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.wv13uc7.mongodb.net/?appName=Cluster0`;

const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});

app.get("/", (req, res) => {
  res.send("Smart server is running");
});

async function run() {
  try {
    await client.connect();
    const db = client.db("smart_db");
    const productsCollection = db.collection("products");
    const bidsCollection = db.collection("bids");
    const usersCollection = db.collection("users");

    // app.get('/products', async(req, res)=>{
    //   const cursor = productsCollection.find().sort({price_min: 1}).limit(5);
    //   const result = await cursor.toArray()
    //   res.send(result)
    // })

    //JWT api

    app.post("/getToken", (req, res) => {
      const { email } = req.body;

      if (!email) {
        return res.status(400).send({
          message: "Email is required",
        });
      }

      const token = jwt.sign({ email }, process.env.JWT_SECRET, {
        expiresIn: "1h",
      });

      res.send({ token });
    });

    app.post("/users", async (req, res) => {
      const newuser = req.body;
      const email = newuser.email;
      const query = { email: email };

      const exitingUser = await usersCollection.findOne(query);
      if (exitingUser) {
        res.send({ message: "user already exits" });
      } else {
        const result = await usersCollection.insertOne(newuser);
        res.send(result);
      }
    });

    app.get("/latest-products", async (req, res) => {
      const cursor = productsCollection
        .find()
        .sort({ created_at: -1 })
        .limit(6);
      const result = await cursor.toArray();
      res.send(result);
    });

    // query parameter
    app.get("/products", async (req, res) => {
      const email = req.query.email;
      const query = {};
      if (email) {
        query.email = email;
      }

      const cursor = productsCollection.find(query);
      const result = await cursor.toArray();
      res.send(result);
    });

    app.get("/products/:id", async (req, res) => {
      const id = req.params.id;
      const query = { _id: new ObjectId(id) };
      const result = await productsCollection.findOne(query);
      res.send(result);
    });

    app.post("/products", verifyFireBaseToken, async (req, res) => {
      const newProduct = req.body;
      const result = await productsCollection.insertOne(newProduct);
      res.send(result);
    });

    app.patch("/products/:id", async (req, res) => {
      const id = req.params.id;
      const updatedProduct = req.body;
      const query = { _id: new ObjectId(id) };
      const update = {
        $set: {
          name: updatedProduct.name,
          price: updatedProduct.price,
        },
      };
      const result = await productsCollection.updateOne(query, update);
      res.send(result);
    });

    app.delete("/products/:id", async (req, res) => {
      const id = req.params.id;
      const query = { _id: new ObjectId(id) };
      const result = await productsCollection.deleteOne(query);
      res.send(result);
    });

    //Bids info

    // //Jwt token
    // app.get("/bids",verifyJwtToken, async (req, res) => {
    //   const email = req.query.email;
    //   const query = {};
    //   if (email) {
    //     query.buyer_email = email;
    //   }

    //   // verify user have access to see this data
    //   if(email == req.token_email) {

    //     const cursor = bidsCollection.find(query);
    //     const result = await cursor.toArray();
    //     res.send(result);
    //   }
    //   else{
    //     return res.status(403).send({message: 'forbidden access'})
    //   }
    // });

    // firebase auth to get bids
    app.get("/bids",verifyFireBaseToken, async (req, res) => {

      const email = req.query.email;
      const query = {};
      if (email) {
        if (email != req.token_email)
          return res.status(403).send({ message: "forbidden access" });
        query.buyer_email = email;
      }

      const cursor = bidsCollection.find(query);
      const result = await cursor.toArray();
      res.send(result);
    });

    // Get bids for the owner
    app.get("/products/bids/:id", verifyFireBaseToken, async (req, res) => {
      const id = req.params.id;
      const query = { product: new ObjectId(id) };
      const cursor = bidsCollection.find(query).sort({ bid_price: -1 });
      const result = await cursor.toArray();
      res.send(result);
    });

    app.post("/bids", async (req, res) => {
      const newBid = req.body;
      newBid.product = new ObjectId(newBid.product);
      const result = await bidsCollection.insertOne(newBid);
      res.send(result);
    });

    app.delete("/bids/:id", async (req, res) => {
      const id = req.params.id;
      const query = { _id: new ObjectId(id) };
      const result = await bidsCollection.deleteOne(query);
      res.send(result);
    });

    await client.db("admin").command({ ping: 1 });
    console.log(
      "pinged your deployment. You successfully connected to MongoDB!",
    );
  } finally {
  }
}

run().catch(console.dir);

app.listen(port, () => {
  console.log(`Smart server is runing on port ${port}`);
});

// client.connect()
//     .then(() => {
//         app.listen(port, () => {
//         console.log(`Smart server is runing on port ${port}`);
//   })
// })
//     .catch(console.dir)
