import { config } from "../config/index.js";
import { GoogleGenerativeAI } from "@google/generative-ai";


const GEMINI_MODELS = [
  "gemini-flash-latest",
  "gemini-3.5-flash"
];


const genAI = config.ai.geminiApiKey
  ? new GoogleGenerativeAI(config.ai.geminiApiKey)
  : null;



const CHAT_SYSTEM_PROMPT = `
You are an expert code tutor helping a developer understand their code.

Context:

Language:
{language}

Framework:
{framework}

Programming Paradigm:
{paradigm}

Summary:
{summary}

Time Complexity:
{timeComplexity}

Space Complexity:
{spaceComplexity}


Original Code:

\`\`\`{language}
{originalCode}
\`\`\`


Answer the user's follow-up question based on this code.

Rules:

- Be concise and clear.
- Explain concepts educationally.
- Provide practical solutions.
- Reference specific parts of the code.
- Suggest improvements when needed.
- Keep answers related to programming.

If the question is unrelated to the code, politely redirect the user.
`;



async function callGemini(prompt, modelName) {

  if (!genAI) {
    throw new Error(
      "Gemini API key is not configured"
    );
  }


  const model =
    genAI.getGenerativeModel({
      model: modelName
    });


  const result =
    await model.generateContent(prompt);


  const response =
    await result.response;


  return response.text();

}



async function generateWithFallback(prompt) {


  let lastError;


  for (const model of GEMINI_MODELS) {

    try {

      console.log(
        `Trying Gemini model: ${model}`
      );


      const response =
        await callGemini(
          prompt,
          model
        );


      return {
        text: response,
        model
      };


    } catch(error) {


      console.error(
        `${model} failed`,
        error.message
      );


      lastError = error;

    }

  }


  throw new Error(
    `All Gemini models failed: ${lastError.message}`
  );

}



export const chatService = {


  async sendMessage(
    analysis,
    userMessage
  ) {


    const systemPrompt =
      CHAT_SYSTEM_PROMPT

      .replace(
        "{language}",
        analysis.language || "Unknown"
      )

      .replace(
        "{framework}",
        analysis.framework || "None detected"
      )

      .replace(
        "{paradigm}",
        analysis.paradigm || "Not specified"
      )

      .replace(
        "{summary}",
        analysis.summary || "No summary available"
      )

      .replace(
        "{timeComplexity}",
        analysis.complexity_time || "Not analyzed"
      )

      .replace(
        "{spaceComplexity}",
        analysis.complexity_space || "Not analyzed"
      )

      .replace(
        "{originalCode}",
        analysis.original_code || "Code unavailable"
      );



    const prompt = `
${systemPrompt}


User Question:

${userMessage}
`;



    try {


      const result =
        await generateWithFallback(
          prompt
        );


      return {
        message:
          result.text.trim(),

        model:
          result.model,

        provider:
          "gemini"
      };


    } catch(error) {


      console.error(
        "Gemini chat error:",
        error
      );


      throw new Error(
        "Unable to generate AI response"
      );

    }

  }

};