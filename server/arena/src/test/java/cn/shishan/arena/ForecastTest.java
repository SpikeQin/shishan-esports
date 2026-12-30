package cn.shishan.arena;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
class ForecastTest {
    @Test void logisticRatingForecast(){
        assertEquals(.5,ScoreBoard.chance(1500,1500),1e-8);
        assertEquals(.549,ScoreBoard.chance(1612,1578),.001);
        assertEquals(1,ScoreBoard.chance(1612,1578)+ScoreBoard.chance(1578,1612),1e-8);
    }
}
