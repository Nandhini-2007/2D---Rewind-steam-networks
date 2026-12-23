"use strict";

const canvas = document.getElementById("gameCanvas");
const context = canvas.getContext("2d");
const mainMenu = document.getElementById("mainMenu");
const startButton = document.getElementById("startButton");
const gameMessage = document.getElementById("gameMessage");

if (!context) {
    throw new Error("HTML5 Canvas 2D context is not supported.");
}

context.clearRect(0, 0, canvas.width, canvas.height);

startButton.addEventListener("click", () => {
    mainMenu.hidden = true;
    gameMessage.hidden = false;
});
