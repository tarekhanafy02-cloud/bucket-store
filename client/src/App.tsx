import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "./lib/queryClient";
import StorePage from "./pages/store";

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <StorePage />
    </QueryClientProvider>
  );
}

export default App;
