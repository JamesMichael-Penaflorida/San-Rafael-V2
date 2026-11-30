const bcrypt = require("bcryptjs");
const readline = require("readline");

const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
});

rl.question("Enter password to hash: ", async (password) => {
    if (!password) {
        console.log("Password cannot be empty.");
        rl.close();
        return;
    }

    const hash = await bcrypt.hash(password, 12);

    console.log("\nGenerated Password Hash:");
    console.log(hash);

    rl.close();
});