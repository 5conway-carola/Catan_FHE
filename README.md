# Catan_FHE: A FHE-based “Settlers of Catan” Game with Hidden Resource Production

Catan_FHE is a strategic board game variant of the classic “Settlers of Catan” that incorporates **Zama’s Fully Homomorphic Encryption (FHE) technology** to create a uniquely competitive gaming experience. In this game, players roll dice to gain resource cards each turn, but the catch is that these resource cards are encrypted, leaving other players unaware of your hand. The game underscores the importance of negotiation and deception, elevating the challenge and fun of trading among friends.

## The Challenge of Transparency in Gaming

Traditional board games often rely on visible player resources, creating transparency that can diminish the excitement of negotiation and strategy. In “Settlers of Catan,” knowing an opponent's resources can lead to predictable outcomes and less engaging gameplay. This project addresses the challenge of information asymmetry in trading by ensuring that players' resources remain private until they choose to reveal them. The thrill of negotiation and the strategy involved in bluffing add depth to the gameplay, making each session unique and engaging.

## How FHE Enhances Gameplay Dynamics

By utilizing **Zama’s open-source FHE libraries**, specifically the **Concrete** and **TFHE-rs** libraries, Catan_FHE ensures that players’ resource cards are securely encrypted. This means:

- Players can only see their resources, while all transactions require mutual consent to decrypt the information, ensuring that strategic decisions are made with limited knowledge of opponents' hands.
- The encryption lends an air of mystery and psychology to the game, as players must ascertain when and how to bargain or challenge others based on incomplete information.

This innovative approach fundamentally alters the way players interact, seamlessly merging cryptographic technology with an engaging board game format.

## Core Features

Catan_FHE introduces several exciting features that redefine the gameplay experience:

- **FHE Encrypted Resource Cards:** Your resource cards are encrypted, keeping them private from other players.
- **Mutual Consent for Transactions:** Players must agree before revealing any information, fostering strategic discussions and psychological tactics.
- **Enhanced Diplomacy:** The game emphasizes negotiation and deception, challenging your ability to bluff and influence other players.
- **Social Interaction:** Designed for tabletop settings, the game encourages discussions and interactions among players, making it ideal for social gatherings.

## Technology Stack

Catan_FHE is powered by a robust technology stack, which includes:

- **Zama FHE SDK:** The core library for implementing fully homomorphic encryption.
- **Node.js:** For the backend server, facilitating game logic and interactions.
- **Hardhat/Foundry:** For compiling and deploying smart contracts on the blockchain platform.

## Project Structure

Here’s a glimpse of how the project is organized:

```
Catan_FHE/
├── contracts/
│   └── Catan_FHE.sol
├── src/
│   ├── gameLogic.js
│   ├── player.js
│   └── utils.js
├── tests/
│   └── gameLogic.test.js
├── package.json
└── README.md
```

## Getting Started: Installation Guide

To set up Catan_FHE, you need to follow these steps. Ensure you have Node.js installed on your machine. 

1. **Download the Project:** Grab the project files onto your local machine.
2. **Install Dependencies:**
   ```bash
   npm install
   ```
   This command will fetch all necessary libraries, including Zama’s FHE libraries.
3. **Set Up Environment:** Configure your environment variables as needed to run the game smoothly.

## Building and Running the Project

After installation, you can compile and run Catan_FHE by following these commands:

1. **Compile the Smart Contract:**
   ```bash
   npx hardhat compile
   ```
2. **Run Tests to Ensure Everything Works:**
   ```bash
   npx hardhat test
   ```
3. **Deploy the Smart Contract:**
   ```bash
   npx hardhat run scripts/deploy.js
   ```
4. **Starting the Game:**
   You can start the server with:
   ```bash
   node src/gameLogic.js
   ```
   Follow the prompts to set up a game session.

## Example Code Snippet

Here’s a simple demonstration of how resource management would work in this game.

```javascript
// gameLogic.js
const Player = require('./player');

function rollDice() {
    return Math.floor(Math.random() * 6) + 1;
}

function distributeResources(players) {
    const diceRoll = rollDice();
    players.forEach(player => {
        const resources = player.getResources(diceRoll);
        // Encrypt resources using Zama SDK
        const encryptedResources = Zama.encrypt(resources);
        player.setEncryptedResources(encryptedResources);
    });
}

// Sample function call
const players = [new Player('Alice'), new Player('Bob')];
distributeResources(players);
```

This snippet exemplifies the dice-rolling mechanism, where resources are distributed to players, but immediately encrypted to maintain confidentiality.

## Acknowledgements

Powered by Zama's pioneering work in cryptography, this project benefits from their innovative open-source tools, which make confidential blockchain applications feasible for the gaming community. We extend our gratitude to the Zama team for enabling us to create this unique blend of strategy and privacy.

---

Catan_FHE merges strategic gameplay with cutting-edge technology to create an enthralling tabletop experience. Gather your friends, test your negotiation skills, and enjoy a game where every card counts—and every secret matters!