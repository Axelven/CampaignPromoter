import os
import asyncio
import promptlayer
import json

async def generate_marketing_copy(year: str, make: str, model: str, campaign_goals: str, campaign_type: str = "single", calendar_dates: list = None) -> str:
    """
    Executes a PromptLayer template using PromptLayer's Gateway Architecture.
    Our backend does NOT import or communicate with Google or Anthropic directly!
    """
    print(f"[AI] Asking PromptLayer to handle the LLM request for {year} {make} {model}...")
    
    from dotenv import load_dotenv
    load_dotenv(override=True)
    
    pl_api_key = os.getenv("PROMPTLAYER_API_KEY")
    if not pl_api_key:
        raise ValueError("Missing PROMPTLAYER_API_KEY in .env!")

    # Initialize PromptLayer
    pl = promptlayer.PromptLayer(api_key=pl_api_key)

    # We send ONLY the variables to PromptLayer.
    input_vars = {
        "make": make,
        "model": model,
        "year": year,
        "campaign_goals": campaign_goals
    }
    
    prompt_name = "campaign_copy"
    if campaign_type in ['auto_drip', 'manual_drip']:
        prompt_name = "drip_sequence_generator"
        input_vars["calendar_dates"] = json.dumps(calendar_dates) if calendar_dates else "[]"
    
    # PromptLayer handles formatting the prompt and executing the LLM!
    try:
        pl_response = await asyncio.to_thread(
            pl.run,
            prompt_name=prompt_name,
            input_variables=input_vars
        )
        
        # Extract the final text from PromptLayer's response payload
        raw_response = pl_response.get("raw_response")
        
        # If using Gemini, it returns a GenerateContentResponse object
        if hasattr(raw_response, 'candidates'):
            return raw_response.candidates[0].content.parts[-1].text
            
        # If using Anthropic/OpenAI, it might be a different structure, but we fall back to string casting
        return str(raw_response)
        
    except Exception as e:
        print(f"[Warning] PromptLayer Gateway Error: {e}")
        return f"Error generating copy via PromptLayer: {e}"